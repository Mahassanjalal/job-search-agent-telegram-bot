import type { IJobRepository, ILogger, IJobSource, Job } from "@job-search-bot/core";
import { createJobSearchCriteria, dedupeJobs, resolveLocation } from "@job-search-bot/core";
import type { JobSearchRequestDto } from "../dto/job-search.dto.js";
import { runtimeMetrics } from "../observability/metrics.js";

export interface JobIngestionServiceDependencies {
  readonly jobRepository: IJobRepository;
  readonly jobSources: readonly IJobSource[];
  readonly logger: ILogger;
  readonly sourceTimeoutMs?: number;
  readonly maxSourceConcurrency?: number;
  readonly maxSourceRetries?: number;
  readonly circuitBreakerThreshold?: number;
  readonly circuitBreakerCooldownMs?: number;
}

export interface IngestionSummary {
  readonly fetched: number;
  readonly unique: number;
  readonly inserted: number;
  readonly failed: ReadonlyArray<{ source: string; error: string }>;
}

interface SourceHealthState {
  consecutiveFailures: number;
  openUntil: number;
}

interface SourceExecutionResult {
  readonly source: string;
  readonly jobs: readonly Job[];
  readonly error?: string;
  readonly durationMs: number;
  readonly attempts: number;
}

function errorDetails(error: unknown): { message: string; retryable: boolean } {
  if (typeof error === "object" && error !== null) {
    const value = error as { message?: unknown; retryable?: unknown; statusCode?: unknown };
    const status = typeof value.statusCode === "number" ? value.statusCode : undefined;
    return {
      message: typeof value.message === "string" ? value.message : "Unknown source error",
      retryable: value.retryable === true || status === 0 || status === 429 || (status !== undefined && status >= 500),
    };
  }
  return { message: String(error), retryable: false };
}

function mapWithConcurrency<T, U>(
  items: readonly T[],
  concurrency: number,
  mapper: (item: T, index: number) => Promise<U>,
): Promise<U[]> {
  const output = new Array<U>(items.length);
  let cursor = 0;
  const workerCount = Math.min(items.length, Math.max(1, concurrency));
  return Promise.all(Array.from({ length: workerCount }, async () => {
    while (true) {
      const index = cursor++;
      if (index >= items.length) return;
      output[index] = await mapper(items[index]!, index);
    }
  })).then(() => output);
}

export class JobIngestionService {
  private readonly sourceHealth = new Map<string, SourceHealthState>();
  private readonly sourceTimeoutMs: number;
  private readonly maxSourceConcurrency: number;
  private readonly maxSourceRetries: number;
  private readonly circuitBreakerThreshold: number;
  private readonly circuitBreakerCooldownMs: number;

  constructor(private readonly deps: JobIngestionServiceDependencies) {
    this.sourceTimeoutMs = deps.sourceTimeoutMs ?? 40_000;
    this.maxSourceConcurrency = deps.maxSourceConcurrency ?? 3;
    this.maxSourceRetries = deps.maxSourceRetries ?? 1;
    this.circuitBreakerThreshold = deps.circuitBreakerThreshold ?? 3;
    this.circuitBreakerCooldownMs = deps.circuitBreakerCooldownMs ?? 60_000;
  }

  public async fetchAndPersist(request: JobSearchRequestDto): Promise<IngestionSummary> {
    this.deps.logger.info(
      {
        hasQuery: Boolean(request.query?.trim()),
        skillCount: request.skills?.length ?? 0,
        hasLocation: Boolean(request.location?.trim()),
        remoteRequested: request.remote ?? null,
        configuredSources: this.deps.jobSources.length,
      },
      "JobIngestionService.fetchAndPersist",
    );

    const query = request.query || request.skills?.join(" ") || "";
    const resolved = resolveLocation(request.location);
    const criteria = createJobSearchCriteria({
      query,
      skills: request.skills ?? [],
      location: resolved
        ? { city: resolved.city, country: resolved.country, remote: request.remote ?? false }
        : undefined,
      remote: request.remote,
      page: 0,
      limit: 50,
    });

    const results = await mapWithConcurrency(
      this.deps.jobSources,
      this.maxSourceConcurrency,
      async (source): Promise<SourceExecutionResult> => this.fetchFromSource(source, criteria),
    );

    const failed: Array<{ source: string; error: string }> = [];
    const combined: Job[] = [];
    for (const result of results) {
      if (result.error) {
        failed.push({ source: result.source, error: result.error });
      } else {
        combined.push(...result.jobs);
      }
    }

    const fetched = combined.length;
    const unique = dedupeJobs(combined);
    this.deps.logger.info(
      { fetched, duplicatesRemoved: fetched - unique.length, unique: unique.length },
      "JobIngestionService: DEDUPED across sources",
    );

    let inserted = 0;
    if (unique.length > 0) {
      const saveResult = await this.deps.jobRepository.saveMany(unique);
      if (saveResult.ok) {
        inserted = saveResult.value.length;
      } else {
        this.deps.logger.error(
          { error: saveResult.error.message, requested: unique.length },
          "JobIngestionService: PERSIST FAILED",
        );
      }
    }

    this.deps.logger.info(
      { fetched, unique: unique.length, inserted, failedSources: failed.length },
      "JobIngestionService.fetchAndPersist complete",
    );
    return { fetched, unique: unique.length, inserted, failed };
  }

  private async fetchFromSource(
    source: IJobSource,
    criteria: ReturnType<typeof createJobSearchCriteria>,
  ): Promise<SourceExecutionResult> {
    const startedAt = Date.now();
    const state = this.sourceHealth.get(source.name) ?? { consecutiveFailures: 0, openUntil: 0 };
    this.sourceHealth.set(source.name, state);

    if (state.openUntil > Date.now()) {
      const remainingMs = state.openUntil - Date.now();
      const error = `Circuit breaker open; retry in ${Math.ceil(remainingMs / 1_000)} seconds`;
      runtimeMetrics.incrementCounter("job_source_requests_total", { source: source.name, outcome: "circuit_open" });
      this.deps.logger.warn({ source: source.name, remainingMs }, "Job source skipped by circuit breaker");
      return { source: source.name, jobs: [], error, durationMs: 0, attempts: 0 };
    }
    if (state.openUntil !== 0) {
      state.openUntil = 0;
      this.deps.logger.info({ source: source.name }, "Job source circuit breaker half-open");
    }

    let lastError = "Unknown source error";
    let attempts = 0;
    for (let attempt = 0; attempt <= this.maxSourceRetries; attempt++) {
      attempts++;
      try {
        const result = await this.withTimeout(
          source.search(criteria),
          this.sourceTimeoutMs,
          source.name,
        );
        if (result.ok) {
          state.consecutiveFailures = 0;
          state.openUntil = 0;
          const durationMs = Date.now() - startedAt;
          runtimeMetrics.incrementCounter("job_source_requests_total", { source: source.name, outcome: "success" });
          runtimeMetrics.observeHistogram("job_source_request_duration_ms", durationMs, [100, 250, 500, 1_000, 2_500, 5_000, 10_000, 30_000, 60_000], { source: source.name });
          this.deps.logger.info(
            { source: source.name, outcome: "success", durationMs, attempts, jobs: result.value.jobs.length },
            "job_source_health",
          );
          return { source: source.name, jobs: result.value.jobs, durationMs, attempts };
        }
        const details = errorDetails(result.error);
        lastError = details.message;
        if (!details.retryable || attempt >= this.maxSourceRetries) break;
      } catch (error) {
        const details = errorDetails(error);
        lastError = details.message;
        if (!details.retryable || attempt >= this.maxSourceRetries) break;
      }

      const backoffMs = Math.min(2_000, 250 * 2 ** attempt) + Math.floor(Math.random() * 100);
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
    }

    state.consecutiveFailures++;
    if (state.consecutiveFailures >= this.circuitBreakerThreshold) {
      state.openUntil = Date.now() + this.circuitBreakerCooldownMs;
      this.deps.logger.error(
        { source: source.name, consecutiveFailures: state.consecutiveFailures, cooldownMs: this.circuitBreakerCooldownMs },
        "Job source circuit breaker opened",
      );
    }
    const durationMs = Date.now() - startedAt;
    runtimeMetrics.incrementCounter("job_source_requests_total", { source: source.name, outcome: "failure" });
    runtimeMetrics.observeHistogram("job_source_request_duration_ms", durationMs, [100, 250, 500, 1_000, 2_500, 5_000, 10_000, 30_000, 60_000], { source: source.name });
    this.deps.logger.warn(
      { source: source.name, outcome: "failure", durationMs, attempts, consecutiveFailures: state.consecutiveFailures },
      "job_source_health",
    );
    return { source: source.name, jobs: [], error: lastError, durationMs, attempts };
  }

  private async withTimeout<T>(promise: Promise<T>, timeoutMs: number, source: string): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        promise,
        new Promise<T>((_, reject) => {
          timer = setTimeout(() => {
            const error = new Error(`Job source ${source} timed out after ${timeoutMs}ms`);
            Object.assign(error, { retryable: true, statusCode: 0 });
            reject(error);
          }, timeoutMs);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}

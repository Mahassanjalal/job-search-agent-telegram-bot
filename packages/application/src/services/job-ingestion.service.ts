import type { IJobRepository, ILogger, IJobSource, Job } from "@job-search-bot/core";
import { createJobSearchCriteria, dedupeJobs, resolveLocation } from "@job-search-bot/core";
import type { JobSearchRequestDto } from "../dto/job-search.dto.js";

export interface JobIngestionServiceDependencies {
  readonly jobRepository: IJobRepository;
  readonly jobSources: readonly IJobSource[];
  readonly logger: ILogger;
}

export interface IngestionSummary {
  /** Total jobs collected before dedup (sum of all sources, incl. cross-source dupes). */
  readonly fetched: number;
  /** Unique jobs after cross-source dedup. */
  readonly unique: number;
  /** Unique jobs actually inserted (existing rows skipped). */
  readonly inserted: number;
  /** Sources that failed (name -> error message). */
  readonly failed: ReadonlyArray<{ source: string; error: string }>;
}

export class JobIngestionService {
  private readonly deps: JobIngestionServiceDependencies;

  constructor(deps: JobIngestionServiceDependencies) {
    this.deps = deps;
  }

  /**
   * Fetch every configured job source concurrently, combine their results,
   * drop duplicates that appear across multiple providers, and persist the
   * unique set. Failures of individual sources are isolated — one bad source
   * does not abort the others.
   */
  public async fetchAndPersist(request: JobSearchRequestDto): Promise<IngestionSummary> {
    // Search criteria can contain personal candidate information. Log only
    // operational metadata; never emit raw query, skill or location values.
    this.deps.logger.info(
      {
        hasQuery: Boolean(request.query?.trim()),
        skillCount: request.skills?.length ?? 0,
        hasLocation: Boolean(request.location?.trim()),
        remoteRequested: request.remote ?? null,
      },
      "JobIngestionService.fetchAndPersist",
    );

    // Build a clean search query — use skills if query is empty
    const query = request.query || request.skills?.join(" ") || "";

    // Resolve the free-text location into a real { city, country } so GCC and other
    // regions are honored by the downstream job sources (instead of a hardwired "AE").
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

    // 1) FETCH IN PARALLEL — all sources run concurrently instead of sequentially.
    const results = await Promise.allSettled(
      this.deps.jobSources.map(async (source) => {
        this.deps.logger.info({ source: source.name }, "JobIngestionService: FETCHING from source");
        const result = await source.search(criteria);
        if (!result.ok) {
          this.deps.logger.error(
            { source: source.name, statusCode: result.error.statusCode, error: result.error.message },
            "JobIngestionService: SOURCE FAILED",
          );
          throw Object.assign(new Error(result.error.message), {
            source: source.name,
            statusCode: result.error.statusCode,
          });
        }
        this.deps.logger.info(
          { source: source.name, count: result.value.jobs.length },
          "JobIngestionService: SOURCE RESPONSE received",
        );
        return result.value.jobs;
      }),
    );

    // 2) COMBINE — flatten successful results; record failures.
    const failed: Array<{ source: string; error: string }> = [];
    const combined: Job[] = [];
    for (const r of results) {
      if (r.status === "fulfilled") {
        combined.push(...r.value);
      } else {
        const reason = r.reason as Error & { source?: string };
        const source = reason.source ?? "unknown";
        failed.push({ source, error: reason.message });
      }
    }

    const fetched = combined.length;

    // 3) DEDUPE ACROSS SOURCES — collapse the same posting scraped from multiple
    // providers (e.g. LinkedIn + Indeed) into a single record.
    const unique = dedupeJobs(combined);
    const duplicatesRemoved = fetched - unique.length;

    this.deps.logger.info(
      { fetched, duplicatesRemoved, unique: unique.length },
      "JobIngestionService: DEDUPED across sources",
    );

    // 4) PERSIST — saveMany skips rows that already exist (stable per-source id).
    let inserted = 0;
    const saveResult = await this.deps.jobRepository.saveMany(unique);
    if (saveResult.ok) {
      inserted = saveResult.value.length;
      this.deps.logger.info(
        { requested: unique.length, inserted },
        "JobIngestionService: PERSISTED unique jobs",
      );
    } else {
      this.deps.logger.error(
        { error: saveResult.error.message, requested: unique.length },
        "JobIngestionService: PERSIST FAILED",
      );
    }

    this.deps.logger.info(
      { fetched, unique: unique.length, inserted, failedSources: failed.length },
      "JobIngestionService.fetchAndPersist complete",
    );

    return { fetched, unique: unique.length, inserted, failed };
  }
}

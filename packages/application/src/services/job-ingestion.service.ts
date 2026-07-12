import type { IJobRepository, ILogger, IJobSource } from "@job-search-bot/core";
import { createJobSearchCriteria } from "@job-search-bot/core";
import type { JobSearchRequestDto } from "../dto/job-search.dto.js";

export interface JobIngestionServiceDependencies {
  readonly jobRepository: IJobRepository;
  readonly jobSources: readonly IJobSource[];
  readonly logger: ILogger;
}

export class JobIngestionService {
  private readonly deps: JobIngestionServiceDependencies;

  constructor(deps: JobIngestionServiceDependencies) {
    this.deps = deps;
  }

  public async fetchAndPersist(request: JobSearchRequestDto): Promise<number> {
    this.deps.logger.info(
      { query: request.query, skills: request.skills, location: request.location },
      "JobIngestionService.fetchAndPersist",
    );

    // Build a clean search query — use skills if query is empty
    const query = request.query || request.skills?.join(" ") || "";

    const criteria = createJobSearchCriteria({
      query,
      skills: request.skills ?? [],
      location: request.location
        ? { city: request.location, country: "AE", remote: request.remote ?? false }
        : undefined,
      remote: request.remote,
      page: 0,
      limit: 20,
    });

    let totalInserted = 0;

    for (const source of this.deps.jobSources) {
      this.deps.logger.info({ source: source.name }, "Fetching from job source");

      const result = await source.search(criteria);

      if (result.ok) {
        const sourceResult = result.value;
        this.deps.logger.info(
          { source: source.name, count: sourceResult.jobs.length },
          "Jobs fetched from source",
        );

        const saveResult = await this.deps.jobRepository.saveMany(sourceResult.jobs);
        if (saveResult.ok) {
          totalInserted += saveResult.value.length;
        } else {
          this.deps.logger.error(
            { source: source.name, error: saveResult.error.message },
            "Failed to persist jobs from source",
          );
        }
      } else {
        this.deps.logger.error(
          { source: source.name, error: result.error.message, statusCode: result.error.statusCode },
          "Failed to fetch jobs from source",
        );
      }
    }

    return totalInserted;
  }
}

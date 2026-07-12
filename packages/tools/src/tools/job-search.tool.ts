import type { IJobRepository, ILogger } from "@job-search-bot/core";
import type { JobSearchCriteria, JobSearchResult } from "@job-search-bot/core";

export interface JobSearchToolDependencies {
  readonly jobRepository: IJobRepository;
  readonly logger: ILogger;
}

export class JobSearchTool {
  private readonly deps: JobSearchToolDependencies;

  constructor(deps: JobSearchToolDependencies) {
    this.deps = deps;
  }

  public async execute(criteria: JobSearchCriteria): Promise<JobSearchResult> {
    this.deps.logger.info(
      { skills: criteria.skills, location: criteria.location?.city, remote: criteria.remote, query: criteria.query },
      "JobSearchTool.execute: REQUEST (repo.search)",
    );

    const result = await this.deps.jobRepository.search(criteria);

    return result.match({
      ok: (searchResult) => {
        this.deps.logger.info(
          { returned: searchResult.jobs.length, total: searchResult.total, page: searchResult.page },
          "JobSearchTool.execute: RESPONSE (repo.search ok)",
        );
        return searchResult;
      },
      err: (error) => {
        this.deps.logger.error({ error: error.message, context: error.context }, "JobSearchTool.search failed");
        throw error;
      },
    });
  }
}

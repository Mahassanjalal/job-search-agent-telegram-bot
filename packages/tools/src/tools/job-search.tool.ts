import type { IJobRepository, ILogger } from "@job-search-bot/core";
import type { JobSearchCriteria, JobSearchResult } from "@job-search-bot/core";

export interface JobSearchToolDependencies {
  readonly jobRepository: IJobRepository;
  readonly logger: ILogger;
}
export class JobSearchTool {
  constructor(private readonly deps: JobSearchToolDependencies) {}

  public async execute(criteria: JobSearchCriteria): Promise<JobSearchResult> {
    // Search terms, candidate skills and locations are personal data. Keep logs
    // useful for operations without copying user-provided values into log storage.
    this.deps.logger.info(
      {
        hasQuery: Boolean(criteria.query?.trim()),
        skillCount: criteria.skills.length,
        hasLocation: Boolean(criteria.location),
        remote: criteria.remote,
        hasSalaryPreference: Boolean(criteria.salary),
        visaSponsorshipRequired: criteria.visaSponsorship === true,
      },
      "JobSearchTool.execute: REQUEST",
    );

    const result = await this.deps.jobRepository.search(criteria);
    return result.match({
      ok: (searchResult) => {
        this.deps.logger.info(
          { returned: searchResult.jobs.length, total: searchResult.total, page: searchResult.page },
          "JobSearchTool.execute: RESPONSE",
        );
        return searchResult;
      },
      err: (error) => {
        // Database error context may include the original criteria; never log it.
        this.deps.logger.error({ error: error.message, code: error.code }, "JobSearchTool.search failed");
        throw error;
      },
    });
  }
}

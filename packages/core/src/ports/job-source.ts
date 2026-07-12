import type { Result } from "../types/result.js";
import type { Job } from "../domain/job.js";
import type { JobSearchCriteria } from "../domain/job-search-criteria.js";
import type { HttpError } from "../errors/infrastructure-error.js";

export interface JobSourceResult {
  readonly jobs: readonly Job[];
  readonly source: string;
}

/**
 * Port for fetching job listings from external sources (SerpAPI / Google Jobs).
 * Each implementation talks to one external API and returns parsed Job entities.
 */
export interface IJobSource {
  readonly name: string;
  search(criteria: JobSearchCriteria): Promise<Result<JobSourceResult, HttpError>>;
}

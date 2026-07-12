import type { Result } from "../types/result.js";
import type { Job } from "../domain/job.js";
import type { JobSearchCriteria } from "../domain/job-search-criteria.js";
import type { DatabaseError } from "../errors/infrastructure-error.js";

export interface JobSearchResult {
  readonly jobs: readonly Job[];
  readonly total: number;
  readonly page: number;
  readonly totalPages: number;
}

export interface IJobRepository {
  findById(id: string): Promise<Result<Job, DatabaseError>>;
  search(criteria: JobSearchCriteria): Promise<Result<JobSearchResult, DatabaseError>>;
  save(job: Job): Promise<Result<Job, DatabaseError>>;
  saveMany(jobs: readonly Job[]): Promise<Result<readonly Job[], DatabaseError>>;
  delete(id: string): Promise<Result<void, DatabaseError>>;
}

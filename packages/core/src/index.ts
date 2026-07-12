// Types
export { type Result, ok, fail } from "./types/result.js";

// Errors
export { DomainError } from "./errors/domain-error.js";
export {
  JobNotFoundError,
  InvalidJobDataError,
  UserNotFoundError,
  InvalidSalaryError,
  InvalidLocationError,
  PreferenceNotFoundError,
} from "./errors/domain-error.js";
export { ApplicationError, DomainApplicationError, AgentExecutionError, WorkflowError } from "./errors/application-error.js";
export {
  InfrastructureError,
  DatabaseError,
  RedisError,
  HttpError,
  ConfigurationError,
} from "./errors/infrastructure-error.js";

// Domain
export {
  JobSchema,
  EmploymentTypeSchema,
  type Job,
  type EmploymentType,
  createJob,
} from "./domain/job.js";
export {
  UserProfileSchema,
  type UserProfile,
  createUserProfile,
} from "./domain/user-profile.js";
export {
  JobSearchCriteriaSchema,
  type JobSearchCriteria,
  createJobSearchCriteria,
} from "./domain/job-search-criteria.js";
export { SalaryRangeSchema, type SalaryRange, createSalaryRange } from "./domain/salary-range.js";
export { LocationSchema, type Location, createLocation, resolveLocation } from "./domain/location.js";
export { EmailSchema, type Email, createEmail } from "./domain/email.js";
export {
  RankingFactorsSchema,
  type RankingFactors,
  type RankedJob,
  defaultRankingWeights,
  calculateRankingFactors,
  calculateOverallScore,
} from "./domain/job-ranking.js";
export {
  SavedSearchSchema,
  type SavedSearch,
  createSavedSearch,
} from "./domain/saved-search.js";
export {
  ConversationSessionSchema,
  type ConversationSession,
  createConversationSession,
} from "./domain/conversation-session.js";
export {
  UsageMetricSchema,
  type UsageMetric,
  createUsageMetric,
} from "./domain/usage-metric.js";
export {
  createStableJobId,
  createJobDedupeKey,
  dedupeJobs,
  normalizeText,
  normalizeUrl,
  type StableJobIdInput,
} from "./domain/job-id.js";

// Ports
export type { IJobRepository, JobSearchResult } from "./ports/job-repository.js";
export type { IUserRepository } from "./ports/user-repository.js";
export type { ICacheRepository } from "./ports/cache-repository.js";
export type { ILogger } from "./ports/logger.js";
export type { IHttpClient, HttpRequestOptions } from "./ports/http-client.js";
export type { IJobSource, JobSourceResult } from "./ports/job-source.js";
export type { IBrowserClient, BrowserFetchOptions } from "./ports/browser-client.js";
export type { ISavedSearchRepository } from "./ports/saved-search-repository.js";
export type { IConversationRepository } from "./ports/conversation-repository.js";
export type { IUsageRepository } from "./ports/usage-repository.js";

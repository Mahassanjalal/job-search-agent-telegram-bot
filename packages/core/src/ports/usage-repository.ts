import type { Result } from "../types/result.js";
import type { UsageMetric } from "../domain/usage-metric.js";
import type { DatabaseError } from "../errors/infrastructure-error.js";

export interface IUsageRepository {
  incrementSearches(userId: string): Promise<Result<UsageMetric, DatabaseError>>;
  getToday(userId: string): Promise<Result<UsageMetric | null, DatabaseError>>;
  getUsageSince(userId: string, sinceDate: string): Promise<Result<number, DatabaseError>>;
}

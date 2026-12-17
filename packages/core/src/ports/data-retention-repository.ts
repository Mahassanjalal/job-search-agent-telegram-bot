import type { Result } from "../types/result.js";
import type { DatabaseError } from "../errors/infrastructure-error.js";

export interface DataRetentionCutoffs {
  readonly conversationsBefore: Date;
  readonly savedSearchesBefore: Date;
  readonly searchHistoryBefore: Date;
  readonly usageBeforeDate: string;
  readonly sentNotificationsBefore: Date;
  readonly deadNotificationsBefore: Date;
}
export interface DataRetentionSummary {
  readonly conversationsDeleted: number;
  readonly savedSearchesDeleted: number;
  readonly searchHistoryDeleted: number;
  readonly usageMetricsDeleted: number;
  readonly sentNotificationsScrubbed: number;
  readonly deadNotificationsExpired: number;
}
export interface IDataRetentionRepository {
  purgeExpired(cutoffs: DataRetentionCutoffs): Promise<Result<DataRetentionSummary, DatabaseError>>;
}

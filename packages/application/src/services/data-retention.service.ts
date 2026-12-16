import type { IDataRetentionRepository, ILogger } from "@job-search-bot/core";

export interface DataRetentionPolicy {
  readonly conversationDays: number;
  readonly savedSearchDays: number;
  readonly searchHistoryDays: number;
  readonly usageMetricDays: number;
  readonly sentNotificationDays: number;
  readonly deadNotificationDays: number;
}
export class DataRetentionService {
  constructor(private readonly deps: {
    repository: IDataRetentionRepository;
    logger: ILogger;
    policy: DataRetentionPolicy;
  }) {
    for (const [key, value] of Object.entries(deps.policy)) {
      if (!Number.isInteger(value) || value < 1 || value > 3_650) {
        throw new Error(`Invalid data retention policy: ${key} must be between 1 and 3650 days.`);
      }
    }
  }
  async runOnce(): Promise<void> {
    const now = Date.now();
    const daysAgo = (days: number) => new Date(now - days * 86_400_000);
    const result = await this.deps.repository.purgeExpired({
      conversationsBefore: daysAgo(this.deps.policy.conversationDays),
      savedSearchesBefore: daysAgo(this.deps.policy.savedSearchDays),
      searchHistoryBefore: daysAgo(this.deps.policy.searchHistoryDays),
      usageBeforeDate: daysAgo(this.deps.policy.usageMetricDays).toISOString().slice(0, 10),
      sentNotificationsBefore: daysAgo(this.deps.policy.sentNotificationDays),
      deadNotificationsBefore: daysAgo(this.deps.policy.deadNotificationDays),
    });
    if (!result.ok) throw result.error;
    this.deps.logger.info({ ...result.value, policy: this.deps.policy }, "Data retention run completed");
  }
}

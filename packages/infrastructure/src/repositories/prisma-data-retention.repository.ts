import { ok, fail, DatabaseError } from "@job-search-bot/core";
import type { IDataRetentionRepository, DataRetentionCutoffs, DataRetentionSummary } from "@job-search-bot/core";
import { getPrismaClient } from "../prisma/prisma.client.js";

export class PrismaDataRetentionRepository implements IDataRetentionRepository {
  private readonly prisma = getPrismaClient();

  async purgeExpired(cutoffs: DataRetentionCutoffs): Promise<import("@job-search-bot/core").Result<DataRetentionSummary, DatabaseError>> {
    try {
      const [conversations, savedSearches, searchHistory, usageMetrics, sentNotifications, deadNotifications] =
        await this.prisma.$transaction([
          this.prisma.conversationSession.deleteMany({ where: { lastMessageAt: { lt: cutoffs.conversationsBefore } } }),
          this.prisma.savedSearch.deleteMany({ where: { createdAt: { lt: cutoffs.savedSearchesBefore } } }),
          this.prisma.searchHistory.deleteMany({ where: { createdAt: { lt: cutoffs.searchHistoryBefore } } }),
          this.prisma.usageMetric.deleteMany({ where: { date: { lt: cutoffs.usageBeforeDate } } }),
          // Keep idempotency tombstones; scrub payload/recipient data instead of deleting sent rows.
          this.prisma.notificationOutbox.updateMany({
            where: { status: "sent", updatedAt: { lt: cutoffs.sentNotificationsBefore }, message: { not: "" } },
            data: { message: "", chatId: "", lastError: null },
          }),
          // Keep the unique idempotency key but remove old dead-letter PII and payload.
          this.prisma.notificationOutbox.updateMany({
            where: { status: "dead", updatedAt: { lt: cutoffs.deadNotificationsBefore } },
            data: { status: "expired", message: "", chatId: "", lastError: null, lockedAt: null, lockToken: null },
          }),
        ]);
      return ok({
        conversationsDeleted: conversations.count,
        savedSearchesDeleted: savedSearches.count,
        searchHistoryDeleted: searchHistory.count,
        usageMetricsDeleted: usageMetrics.count,
        sentNotificationsScrubbed: sentNotifications.count,
        deadNotificationsExpired: deadNotifications.count,
      });
    } catch {
      return fail(new DatabaseError("RETENTION_FAILED", "Could not purge expired user data", {}, true));
    }
  }
}

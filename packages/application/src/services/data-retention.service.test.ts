import { afterEach, describe, expect, it, vi } from "vitest";
import { ok } from "@job-search-bot/core";
import { DataRetentionService } from "./data-retention.service.js";

afterEach(() => vi.useRealTimers());

describe("DataRetentionService", () => {
  it("passes retention cutoffs derived from the configured policy", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-16T00:00:00.000Z"));
    const repository = { purgeExpired: vi.fn(async () => ok({
      conversationsDeleted: 2, searchHistoryDeleted: 3, usageMetricsDeleted: 4,
      sentNotificationsScrubbed: 5, deadNotificationsExpired: 6,
    })) };
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
    const service = new DataRetentionService({
      repository: repository as never, logger: logger as never,
      policy: { conversationDays: 90, searchHistoryDays: 365, usageMetricDays: 365, sentNotificationDays: 90, deadNotificationDays: 30 },
    });
    await service.runOnce();
    expect(repository.purgeExpired).toHaveBeenCalledWith({
      conversationsBefore: new Date("2026-09-17T00:00:00.000Z"),
      searchHistoryBefore: new Date("2025-12-16T00:00:00.000Z"),
      usageBeforeDate: "2025-12-16",
      sentNotificationsBefore: new Date("2026-09-17T00:00:00.000Z"),
      deadNotificationsBefore: new Date("2026-11-16T00:00:00.000Z"),
    });
  });

  it("rejects retention periods outside the safe range", () => {
    expect(() => new DataRetentionService({
      repository: {} as never, logger: {} as never,
      policy: { conversationDays: 0, searchHistoryDays: 365, usageMetricDays: 365, sentNotificationDays: 90, deadNotificationDays: 30 },
    })).toThrow("Invalid data retention policy");
  });
});

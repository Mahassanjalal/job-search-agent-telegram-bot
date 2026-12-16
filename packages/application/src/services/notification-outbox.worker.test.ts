import { describe, expect, it, vi } from "vitest";
import { ok } from "@job-search-bot/core";
import { NotificationOutboxWorker } from "./notification-outbox.worker.js";

const notification = {
  id: "outbox-1",
  idempotencyKey: "job-alert:user-1:job-1",
  userId: "user-1",
  chatId: "chat-1",
  message: "New job match",
  attempts: 1,
};

function logger() {
  return { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn(), child: vi.fn() };
}

describe("NotificationOutboxWorker", () => {
  it("delivers claimed messages and acknowledges them", async () => {
    const markSent = vi.fn(async () => ok(undefined));
    const deliver = vi.fn(async () => undefined);
    const worker = new NotificationOutboxWorker({
      outboxRepository: {
        claimBatch: vi.fn(async () => ok([notification])),
        markSent,
        markFailed: vi.fn(),
      } as never,
      logger: logger() as never,
      workerId: "worker-1",
    });

    const result = await worker.runOnce(deliver);

    expect(result).toEqual({
      claimed: 1, sent: 1, retried: 0, deadLettered: 0, failed: 0,
    });
    expect(deliver).toHaveBeenCalledWith("chat-1", "New job match");
    expect(markSent).toHaveBeenCalledWith("outbox-1", "worker-1", expect.any(Date));
  });

  it("schedules retry with a persisted failure when Telegram delivery fails", async () => {
    const markFailed = vi.fn(async () => ok("retry" as const));
    const deliver = vi.fn(async () => { throw new Error("Telegram rate limited"); });
    const worker = new NotificationOutboxWorker({
      outboxRepository: {
        claimBatch: vi.fn(async () => ok([notification])),
        markSent: vi.fn(),
        markFailed,
      } as never,
      logger: logger() as never,
      workerId: "worker-1",
      maxAttempts: 8,
    });

    const result = await worker.runOnce(deliver);

    expect(result.retried).toBe(1);
    expect(markFailed).toHaveBeenCalledWith(
      "outbox-1",
      "worker-1",
      "Telegram rate limited",
      expect.any(Date),
      8,
    );
  });

  it("moves a notification to the dead-letter state after the maximum attempt", async () => {
    const markFailed = vi.fn(async () => ok("dead" as const));
    const worker = new NotificationOutboxWorker({
      outboxRepository: {
        claimBatch: vi.fn(async () => ok([{ ...notification, attempts: 8 }])),
        markSent: vi.fn(),
        markFailed,
      } as never,
      logger: logger() as never,
      workerId: "worker-1",
      maxAttempts: 8,
    });

    const result = await worker.runOnce(async () => { throw new Error("chat blocked"); });

    expect(result.deadLettered).toBe(1);
  });

  it("dead-letters permanent Telegram client errors without retrying eight times", async () => {
    const markFailed = vi.fn(async () => ok("dead" as const));
    const forbidden = Object.assign(new Error("Forbidden: bot was blocked by the user"), {
      error_code: 403,
    });
    const worker = new NotificationOutboxWorker({
      outboxRepository: {
        claimBatch: vi.fn(async () => ok([notification])),
        markSent: vi.fn(),
        markFailed,
      } as never,
      logger: logger() as never,
      workerId: "worker-1",
      maxAttempts: 8,
    });

    const result = await worker.runOnce(async () => { throw forbidden; });

    expect(result.deadLettered).toBe(1);
    expect(markFailed).toHaveBeenCalledWith(
      "outbox-1",
      "worker-1",
      forbidden.message,
      expect.any(Date),
      1,
    );
  });

  it("honors Telegram retry_after for rate-limited deliveries", async () => {
    const markFailed = vi.fn(async (
      _id: string,
      _workerId: string,
      _message: string,
      _retryAt: Date,
      _maxAttempts: number,
    ) => ok("retry" as const));
    const rateLimited = Object.assign(new Error("Too Many Requests"), {
      error_code: 429,
      parameters: { retry_after: 30 },
    });
    const before = Date.now();
    const worker = new NotificationOutboxWorker({
      outboxRepository: {
        claimBatch: vi.fn(async () => ok([notification])),
        markSent: vi.fn(),
        markFailed,
      } as never,
      logger: logger() as never,
      workerId: "worker-1",
      maxAttempts: 8,
    });

    const result = await worker.runOnce(async () => { throw rateLimited; });

    const retryAt = markFailed.mock.calls[0]?.[3];
    expect(result.retried).toBe(1);
    expect(retryAt).toBeInstanceOf(Date);
    expect((retryAt as Date).getTime()).toBeGreaterThanOrEqual(before + 30_000);
    expect(markFailed).toHaveBeenCalledWith(
      "outbox-1",
      "worker-1",
      rateLimited.message,
      expect.any(Date),
      8,
    );
  });

  it("does not deliver when claiming the outbox fails", async () => {
    const deliver = vi.fn();
    const worker = new NotificationOutboxWorker({
      outboxRepository: {
        claimBatch: vi.fn(async () => ({ ok: false, error: new Error("database down") })),
        markSent: vi.fn(),
        markFailed: vi.fn(),
      } as never,
      logger: logger() as never,
      workerId: "worker-1",
    });

    await expect(worker.runOnce(deliver)).rejects.toThrow("database down");
    expect(deliver).not.toHaveBeenCalled();
  });
});

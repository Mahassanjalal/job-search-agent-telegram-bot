import { randomUUID } from "node:crypto";
import type { ClaimedNotification, ILogger, INotificationOutboxRepository } from "@job-search-bot/core";
import { runtimeMetrics } from "../observability/metrics.js";

export interface NotificationWorkerDependencies {
  readonly outboxRepository: INotificationOutboxRepository;
  readonly logger: ILogger;
  readonly workerId?: string;
  readonly batchSize?: number;
  readonly leaseMs?: number;
  readonly maxAttempts?: number;
}

export interface NotificationWorkerSummary {
  claimed: number;
  sent: number;
  retried: number;
  deadLettered: number;
  failed: number;
}

interface TelegramErrorDetails {
  readonly message: string;
  readonly errorCode?: number;
  readonly retryAfterSeconds?: number;
}

function getTelegramErrorDetails(error: unknown): TelegramErrorDetails {
  if (error instanceof Error) {
    const value = error as Error & {
      error_code?: unknown;
      parameters?: { retry_after?: unknown };
    };
    return {
      message: value.message,
      ...(typeof value.error_code === "number" ? { errorCode: value.error_code } : {}),
      ...(typeof value.parameters?.retry_after === "number"
        ? { retryAfterSeconds: value.parameters.retry_after }
        : {}),
    };
  }
  return { message: String(error) };
}

export class NotificationOutboxWorker {
  private readonly workerId: string;
  private readonly batchSize: number;
  private readonly leaseMs: number;
  private readonly maxAttempts: number;
  private readonly lastChatAttemptAt = new Map<string, number>();

  constructor(private readonly deps: NotificationWorkerDependencies) {
    this.workerId = deps.workerId ?? randomUUID();
    this.batchSize = deps.batchSize ?? 10;
    this.leaseMs = deps.leaseMs ?? 60_000;
    this.maxAttempts = deps.maxAttempts ?? 8;
  }

  async runOnce(
    deliver: (chatId: string, message: string) => Promise<unknown>,
  ): Promise<NotificationWorkerSummary> {
    const claimedResult = await this.deps.outboxRepository.claimBatch(
      this.workerId,
      new Date(),
      this.leaseMs,
      this.batchSize,
    );
    if (!claimedResult.ok) throw claimedResult.error;

    const summary: NotificationWorkerSummary = {
      claimed: claimedResult.value.length,
      sent: 0,
      retried: 0,
      deadLettered: 0,
      failed: 0,
    };

    // Sequential delivery respects Telegram's per-chat rate limits and keeps
    // the number of in-flight requests bounded by the worker lease.
    for (const notification of claimedResult.value) {
      await this.deliverOne(notification, deliver, summary);
    }

    return summary;
  }

  private async waitForChatRateLimit(chatId: string): Promise<void> {
    const minimumIntervalMs = 1_100;
    const previous = this.lastChatAttemptAt.get(chatId);
    if (previous !== undefined) {
      const waitMs = minimumIntervalMs - (Date.now() - previous);
      if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    this.lastChatAttemptAt.set(chatId, Date.now());
  }

  private async deliverOne(
    notification: ClaimedNotification,
    deliver: (chatId: string, message: string) => Promise<unknown>,
    summary: NotificationWorkerSummary,
  ): Promise<void> {
    try {
      await this.waitForChatRateLimit(notification.chatId);
      await deliver(notification.chatId, notification.message);
      const result = await this.deps.outboxRepository.markSent(
        notification.id,
        this.workerId,
        new Date(),
      );
      if (!result.ok) {
        // Telegram may already have accepted the message. The expired lease
        // will be retried, so delivery semantics are at-least-once, not exactly-once.
        summary.failed++;
        runtimeMetrics.incrementCounter("notification_delivery_total", { outcome: "ack_failed" });
        this.deps.logger.error(
          { outboxId: notification.id, userId: notification.userId },
          "Message delivered but outbox acknowledgement failed",
        );
        return;
      }
      summary.sent++;
      runtimeMetrics.incrementCounter("notification_delivery_total", { outcome: "sent" });
    } catch (error) {
      const details = getTelegramErrorDetails(error);
      const permanentClientError =
        details.errorCode !== undefined &&
        details.errorCode >= 400 &&
        details.errorCode < 500 &&
        details.errorCode !== 429;
      const exponentialDelay = Math.min(
        60 * 60_000,
        5_000 * 2 ** Math.max(0, notification.attempts - 1),
      );
      const retryAfterDelay = details.retryAfterSeconds === undefined
        ? 0
        : Math.max(0, details.retryAfterSeconds) * 1_000 + 500;
      const retryAt = new Date(Date.now() + Math.max(exponentialDelay, retryAfterDelay));
      const result = await this.deps.outboxRepository.markFailed(
        notification.id,
        this.workerId,
        details.message,
        retryAt,
        permanentClientError ? notification.attempts : this.maxAttempts,
      );
      if (!result.ok) {
        summary.failed++;
        runtimeMetrics.incrementCounter("notification_delivery_total", { outcome: "persistence_failed" });
        this.deps.logger.error(
          { outboxId: notification.id, userId: notification.userId },
          "Notification failure could not be persisted",
        );
        return;
      }
      if (result.value === "dead") {
        summary.deadLettered++;
        runtimeMetrics.incrementCounter("notification_delivery_total", { outcome: "dead_lettered" });
      } else {
        summary.retried++;
        runtimeMetrics.incrementCounter("notification_delivery_total", { outcome: "retried" });
      }
      this.deps.logger.warn(
        {
          outboxId: notification.id,
          userId: notification.userId,
          attempt: notification.attempts,
          outcome: result.value,
        },
        "Notification delivery failed",
      );
    }
  }
}

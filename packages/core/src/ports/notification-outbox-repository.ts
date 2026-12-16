import type { Result } from "../types/result.js";
import type { DatabaseError } from "../errors/infrastructure-error.js";

export interface NotificationOutboxMessage {
  readonly idempotencyKey: string;
  readonly userId: string;
  readonly chatId: string;
  readonly message: string;
}

export interface ClaimedNotification extends NotificationOutboxMessage {
  readonly id: string;
  readonly attempts: number;
}

export interface DeadLetterNotification {
  readonly id: string;
  readonly userId: string;
  readonly chatId: string;
  readonly attempts: number;
  readonly lastError: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface INotificationOutboxRepository {
  /** Returns true when a new row was inserted; false when the idempotency key already exists. */
  enqueue(message: NotificationOutboxMessage): Promise<Result<boolean, DatabaseError>>;
  /** Atomically claims due work and reclaims expired worker leases. */
  claimBatch(workerId: string, now: Date, leaseMs: number, limit: number): Promise<Result<readonly ClaimedNotification[], DatabaseError>>;
  markSent(id: string, workerId: string, sentAt: Date): Promise<Result<void, DatabaseError>>;
  markFailed(id: string, workerId: string, error: string, retryAt: Date, maxAttempts: number): Promise<Result<"retry" | "dead", DatabaseError>>;
  /** Lists dead-letter rows without returning their message payload. */
  listDead(limit?: number): Promise<Result<readonly DeadLetterNotification[], DatabaseError>>;
  /** Explicitly requeues one dead-letter row and resets its retry counter. */
  requeueDead(id: string, now: Date): Promise<Result<boolean, DatabaseError>>;
}

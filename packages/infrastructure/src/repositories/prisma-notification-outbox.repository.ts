import { randomUUID } from "node:crypto";
import { DatabaseError, fail, ok } from "@job-search-bot/core";
import type {
  ClaimedNotification,
  DeadLetterNotification,
  INotificationOutboxRepository,
  NotificationOutboxMessage,
  Result,
} from "@job-search-bot/core";
import { getPrismaClient } from "../prisma/prisma.client.js";
import type { PrismaClient } from "@prisma/client";

export class PrismaNotificationOutboxRepository implements INotificationOutboxRepository {
  constructor(private readonly prisma: PrismaClient = getPrismaClient()) {}

  async enqueue(message: NotificationOutboxMessage): Promise<Result<boolean, DatabaseError>> {
    try {
      await this.prisma.notificationOutbox.create({
        data: {
          id: randomUUID(),
          idempotencyKey: message.idempotencyKey,
          userId: message.userId,
          chatId: message.chatId,
          message: message.message,
          status: "pending",
          availableAt: new Date(),
          updatedAt: new Date(),
        },
      });
      return ok(true);
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P2002"
      ) {
        return ok(false);
      }
      return fail(new DatabaseError("OUTBOX_ENQUEUE_FAILED", "Could not enqueue notification", {}, true));
    }
  }

  async claimBatch(
    workerId: string,
    now: Date,
    leaseMs: number,
    limit: number,
  ): Promise<Result<readonly ClaimedNotification[], DatabaseError>> {
    try {
      const leaseExpiredAt = new Date(now.getTime() - leaseMs);
      const claimed = await this.prisma.$transaction(async (tx) => {
        const candidates = await tx.notificationOutbox.findMany({
          where: {
            OR: [
              { status: "pending", availableAt: { lte: now } },
              { status: "processing", lockedAt: { lte: leaseExpiredAt } },
            ],
          },
          orderBy: [{ availableAt: "asc" }, { createdAt: "asc" }],
          take: Math.max(1, Math.min(limit, 100)),
        });

        const ids: string[] = [];
        for (const candidate of candidates) {
          const updated = await tx.notificationOutbox.updateMany({
            where: {
              id: candidate.id,
              status: candidate.status,
              attempts: candidate.attempts,
              lockedAt: candidate.lockedAt,
            },
            data: {
              status: "processing",
              lockedAt: now,
              lockToken: workerId,
              attempts: { increment: 1 },
              updatedAt: now,
            },
          });
          if (updated.count === 1) ids.push(candidate.id);
        }

        return tx.notificationOutbox.findMany({
          where: { id: { in: ids }, status: "processing", lockToken: workerId },
          orderBy: [{ availableAt: "asc" }, { createdAt: "asc" }],
        });
      });

      return ok(claimed.map((row) => ({
        id: row.id,
        idempotencyKey: row.idempotencyKey,
        userId: row.userId,
        chatId: row.chatId,
        message: row.message,
        attempts: row.attempts,
      })));
    } catch {
      return fail(new DatabaseError("OUTBOX_CLAIM_FAILED", "Could not claim pending notifications", {}, true));
    }
  }

  async markSent(id: string, workerId: string, sentAt: Date): Promise<Result<void, DatabaseError>> {
    try {
      const updated = await this.prisma.notificationOutbox.updateMany({
        where: { id, status: "processing", lockToken: workerId },
        data: {
          status: "sent",
          sentAt,
          lockedAt: null,
          lockToken: null,
          lastError: null,
          updatedAt: sentAt,
        },
      });
      return updated.count === 1
        ? ok(undefined)
        : fail(new DatabaseError("OUTBOX_LEASE_LOST", "Notification lease was lost before completion", { id }, true));
    } catch {
      return fail(new DatabaseError("OUTBOX_MARK_SENT_FAILED", "Could not mark notification as sent", { id }, true));
    }
  }

  async markFailed(
    id: string,
    workerId: string,
    error: string,
    retryAt: Date,
    maxAttempts: number,
  ): Promise<Result<"retry" | "dead", DatabaseError>> {
    try {
      const row = await this.prisma.notificationOutbox.findFirst({
        where: { id, status: "processing", lockToken: workerId },
        select: { attempts: true },
      });
      if (!row) {
        return fail(new DatabaseError("OUTBOX_LEASE_LOST", "Notification lease was lost before failure was recorded", { id }, true));
      }
      const status = row.attempts >= maxAttempts ? "dead" : "pending";
      const updated = await this.prisma.notificationOutbox.updateMany({
        where: { id, status: "processing", lockToken: workerId },
        data: {
          status,
          availableAt: retryAt,
          lockedAt: null,
          lockToken: null,
          lastError: error.slice(0, 1000),
          updatedAt: new Date(),
        },
      });
      return updated.count === 1
        ? ok(status === "dead" ? "dead" : "retry")
        : fail(new DatabaseError("OUTBOX_LEASE_LOST", "Notification lease was lost while recording failure", { id }, true));
    } catch {
      return fail(new DatabaseError("OUTBOX_MARK_FAILED_FAILED", "Could not record notification failure", { id }, true));
    }
  }

  async listDead(limit = 20): Promise<Result<readonly DeadLetterNotification[], DatabaseError>> {
    try {
      const rows = await this.prisma.notificationOutbox.findMany({
        where: { status: "dead" },
        orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
        take: Math.max(1, Math.min(limit, 100)),
        select: {
          id: true,
          userId: true,
          chatId: true,
          attempts: true,
          lastError: true,
          createdAt: true,
          updatedAt: true,
        },
      });
      return ok(rows);
    } catch {
      return fail(new DatabaseError("OUTBOX_LIST_DEAD_FAILED", "Could not list dead-letter notifications", {}, true));
    }
  }

  async requeueDead(id: string, now: Date): Promise<Result<boolean, DatabaseError>> {
    try {
      const updated = await this.prisma.notificationOutbox.updateMany({
        where: { id, status: "dead" },
        data: {
          status: "pending",
          attempts: 0,
          availableAt: now,
          lockedAt: null,
          lockToken: null,
          lastError: null,
          sentAt: null,
          updatedAt: now,
        },
      });
      return ok(updated.count === 1);
    } catch {
      return fail(new DatabaseError("OUTBOX_REQUEUE_DEAD_FAILED", "Could not requeue dead-letter notification", { id }, true));
    }
  }
}

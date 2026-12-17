import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaNotificationOutboxRepository } from "./prisma-notification-outbox.repository.js";

const databasePath = resolve(process.cwd(), "src/prisma/data", "outbox-test-" + process.pid + ".db");
const databaseUrl = "file:" + databasePath;
let prisma: PrismaClient;
let repository: PrismaNotificationOutboxRepository;

beforeAll(async () => {
  mkdirSync(resolve(process.cwd(), "src/prisma/data"), { recursive: true });
  prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS notification_outbox (
      id TEXT NOT NULL PRIMARY KEY,
      idempotency_key TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL,
      chat_id TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      attempts INTEGER NOT NULL DEFAULT 0,
      available_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      locked_at DATETIME,
      lock_token TEXT,
      last_error TEXT,
      sent_at DATETIME,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL
    )
  `);
  repository = new PrismaNotificationOutboxRepository(prisma);
});

beforeEach(async () => {
  await prisma.$executeRawUnsafe("DELETE FROM notification_outbox");
});

afterAll(async () => {
  await prisma.$disconnect();
  rmSync(databasePath, { force: true });
});

const message = {
  idempotencyKey: "job-alert:user-1:job-1",
  userId: "user-1",
  chatId: "chat-1",
  message: "New job match",
};

describe("PrismaNotificationOutboxRepository", () => {
  it("enforces durable idempotency keys", async () => {
    expect((await repository.enqueue(message)).unwrap()).toBe(true);
    expect((await repository.enqueue(message)).unwrap()).toBe(false);
  });

  it("claims a pending notification once and respects its active lease", async () => {
    await repository.enqueue(message);
    const now = new Date(Date.now() + 1_000);

    const first = await repository.claimBatch("worker-a", now, 60_000, 10);
    const second = await repository.claimBatch("worker-b", now, 60_000, 10);

    expect(first.unwrap()).toHaveLength(1);
    expect(first.unwrap()[0]?.attempts).toBe(1);
    expect(second.unwrap()).toHaveLength(0);
  });

  it("reclaims work after a worker lease expires", async () => {
    await repository.enqueue(message);
    const now = new Date(Date.now() + 1_000);
    const first = await repository.claimBatch("worker-a", now, 60_000, 10);
    const reclaimed = await repository.claimBatch(
      "worker-b",
      new Date(now.getTime() + 60_001),
      60_000,
      10,
    );

    expect(first.unwrap()).toHaveLength(1);
    expect(reclaimed.unwrap()).toHaveLength(1);
    expect(reclaimed.unwrap()[0]?.attempts).toBe(2);
  });

  it("keeps failed work unavailable until its retry time", async () => {
    await repository.enqueue(message);
    const now = new Date(Date.now() + 1_000);
    const claimed = await repository.claimBatch("worker-a", now, 60_000, 10);
    const item = claimed.unwrap()[0];
    if (!item) throw new Error("Expected claimed notification");

    const retryAt = new Date(now.getTime() + 30_000);
    expect((await repository.markFailed(item.id, "worker-a", "Telegram unavailable", retryAt, 5)).unwrap()).toBe("retry");
    expect((await repository.claimBatch("worker-b", now, 60_000, 10)).unwrap()).toHaveLength(0);

    const retry = await repository.claimBatch("worker-b", retryAt, 60_000, 10);
    expect(retry.unwrap()).toHaveLength(1);
    expect(retry.unwrap()[0]?.attempts).toBe(2);
  });

  it("lists dead-letter metadata without exposing the message body and supports explicit requeue", async () => {
    await repository.enqueue(message);
    const now = new Date(Date.now() + 1_000);
    const claimed = await repository.claimBatch("worker-a", now, 60_000, 10);
    const item = claimed.unwrap()[0];
    if (!item) throw new Error("Expected claimed notification");

    expect((await repository.markFailed(item.id, "worker-a", "recipient blocked", now, 1)).unwrap()).toBe("dead");

    const dead = (await repository.listDead()).unwrap();
    expect(dead).toHaveLength(1);
    expect(dead[0]).toMatchObject({
      id: item.id,
      userId: "user-1",
      chatId: "chat-1",
      attempts: 1,
      lastError: "recipient blocked",
    });
    expect(dead[0]).not.toHaveProperty("message");

    const requeued = await repository.requeueDead(item.id, new Date(now.getTime() + 1_000));
    expect(requeued.unwrap()).toBe(true);
    expect((await repository.listDead()).unwrap()).toHaveLength(0);
    const retry = await repository.claimBatch("worker-b", new Date(now.getTime() + 1_000), 60_000, 10);
    expect(retry.unwrap()).toHaveLength(1);
    expect(retry.unwrap()[0]?.attempts).toBe(1);
  });

  it("does not requeue a notification that is not dead", async () => {
    await repository.enqueue(message);
    expect((await repository.requeueDead("missing-or-pending", new Date())).unwrap()).toBe(false);
    expect((await repository.listDead()).unwrap()).toHaveLength(0);
  });

  it("moves exhausted notifications into the dead-letter state", async () => {
    await repository.enqueue(message);
    const now = new Date(Date.now() + 1_000);
    const claimed = await repository.claimBatch("worker-a", now, 60_000, 10);
    const item = claimed.unwrap()[0];
    if (!item) throw new Error("Expected claimed notification");

    expect((await repository.markFailed(item.id, "worker-a", "blocked", now, 1)).unwrap()).toBe("dead");
    expect((await repository.claimBatch("worker-b", new Date(now.getTime() + 86_400_000), 60_000, 10)).unwrap()).toHaveLength(0);
  });
});

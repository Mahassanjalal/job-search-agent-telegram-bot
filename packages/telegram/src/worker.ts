import { Bot } from "grammy";
import { getEnv } from "@job-search-bot/config";
import { createLogger, PrismaNotificationOutboxRepository, disconnectPrisma } from "@job-search-bot/infrastructure";
import { NotificationOutboxWorker } from "@job-search-bot/application";
import { startHealthServer, stopHealthServer } from "./health.server.js";

async function main(): Promise<void> {
  const env = getEnv();
  const logger = createLogger(env.LOG_LEVEL).child({ service: "notification-worker" });
  const telegram = new Bot(env.TELEGRAM_BOT_TOKEN);
  const outboxRepository = new PrismaNotificationOutboxRepository();
  const healthServer = await startHealthServer({ port: env.WORKER_HEALTH_PORT, serviceName: "notification-worker", logger });
  const worker = new NotificationOutboxWorker({ outboxRepository, logger, batchSize: 10, leaseMs: 60_000, maxAttempts: 8 });

  let active = false;
  let stopping = false;
  const poll = async (): Promise<void> => {
    if (active || stopping) return;
    active = true;
    try {
      const summary = await worker.runOnce((chatId, message) => telegram.api.sendMessage(chatId, message));
      if (summary.claimed > 0) logger.info({ ...summary }, "Notification batch processed");
    } catch (error) {
      logger.error({ error: error instanceof Error ? error.message : String(error) }, "Notification worker poll failed");
    } finally { active = false; }
  };
  logger.info({}, "Notification worker started");
  await poll();
  const timer = setInterval(() => void poll(), 5_000);
  timer.unref();

  const shutdown = async (signal: string): Promise<void> => {
    if (stopping) return;
    stopping = true;
    logger.info({ signal }, "Stopping notification worker");
    clearInterval(timer);
    while (active) await new Promise((resolve) => setTimeout(resolve, 50));
    await stopHealthServer(healthServer);
    await disconnectPrisma();
    logger.info({}, "Notification worker stopped");
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("uncaughtException", (error) => {
    logger.fatal({ error: error.message, stack: error.stack }, "Notification worker crashed");
    void shutdown("uncaught");
  });
}
main().catch((error) => { console.error("Failed to start notification worker:", error); process.exit(1); });

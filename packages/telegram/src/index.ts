import { getEnv } from "@job-search-bot/config";
import {
  createLogger, PrismaJobRepository, PrismaUserRepository, PrismaNotificationOutboxRepository,
  PrismaDataRetentionRepository, HttpClient, SerpApiJobSource, PlaywrightBrowserClient,
  JobicySource, RemoteOkSource, IndeedSource, LinkedInSource, PrismaSavedSearchRepository,
  PrismaConversationRepository, PrismaUsageRepository, disconnectPrisma,
} from "@job-search-bot/infrastructure";
import { configureGeminiProvider } from "@job-search-bot/agent";
import { WorkflowService, DataRetentionService } from "@job-search-bot/application";
import { createBot } from "./bot.js";
import { startHealthServer, stopHealthServer } from "./health.server.js";

async function main(): Promise<void> {
  const env = getEnv();
  const logger = createLogger(env.LOG_LEVEL);
  logger.info({ nodeEnv: env.NODE_ENV }, "Starting Job Search Bot");
  configureGeminiProvider(env.GEMINI_API_KEY);

  const jobRepository = new PrismaJobRepository({ logger: logger.child({ module: "job_repo" }) });
  const userRepository = new PrismaUserRepository({ logger: logger.child({ module: "user_repo" }) });
  const notificationOutboxRepository = new PrismaNotificationOutboxRepository();
  const retentionService = new DataRetentionService({
    repository: new PrismaDataRetentionRepository(),
    logger: logger.child({ module: "data_retention" }),
    policy: {
      conversationDays: env.RETENTION_CONVERSATION_DAYS,
      searchHistoryDays: env.RETENTION_SEARCH_HISTORY_DAYS,
      usageMetricDays: env.RETENTION_USAGE_METRIC_DAYS,
      sentNotificationDays: env.RETENTION_SENT_NOTIFICATION_DAYS,
      deadNotificationDays: env.RETENTION_DEAD_NOTIFICATION_DAYS,
    },
  });
  const httpClient = new HttpClient({ logger: logger.child({ module: "http_client" }) });
  const browserClient = new PlaywrightBrowserClient({
    logger: logger.child({ module: "browser" }),
    headless: env.PLAYWRIGHT_HEADLESS !== "false",
  });
  const conversationRepository = new PrismaConversationRepository(logger.child({ module: "conv_repo" }));
  const savedSearchRepository = new PrismaSavedSearchRepository(logger.child({ module: "saved_repo" }));
  const usageRepository = new PrismaUsageRepository(logger.child({ module: "usage_repo" }));
  const jobSources = [
    ...(env.SERPAPI_API_KEY ? [new SerpApiJobSource({ httpClient, logger: logger.child({ module: "serpapi" }), apiKey: env.SERPAPI_API_KEY })] : []),
    new JobicySource({ httpClient, logger: logger.child({ module: "jobicy" }) }),
    new RemoteOkSource({ httpClient, logger: logger.child({ module: "remoteok" }) }),
    new IndeedSource({ browserClient, logger: logger.child({ module: "indeed" }) }),
    new LinkedInSource({ browserClient, logger: logger.child({ module: "linkedin" }), maxResults: 15, maxDetailFetches: 5 }),
  ];
  const workflowService = new WorkflowService({
    jobRepository, userRepository, jobSources, conversationRepository, savedSearchRepository,
    usageRepository, notificationOutboxRepository, logger: logger.child({ module: "workflow" }),
  });
  const bot = createBot({ workflowService, logger: logger.child({ module: "bot" }) });
  const healthServer = await startHealthServer({ port: env.HEALTH_PORT, serviceName: "telegram-bot", logger });

  let active = false;
  const runNotificationCycle = async (): Promise<void> => {
    if (active) return;
    active = true;
    try {
      const scheduled = await workflowService.notificationService.runDueNotifications();
      if (scheduled.due || scheduled.queued || scheduled.failed) logger.info({ scheduled }, "Notification scheduling cycle completed");
    } catch (error) {
      logger.error({ error: error instanceof Error ? error.message : String(error) }, "Notification cycle failed");
    } finally { active = false; }
  };
  const runRetention = async (): Promise<void> => {
    try { await retentionService.runOnce(); }
    catch (error) { logger.error({ error: error instanceof Error ? error.message : String(error) }, "Data retention run failed"); }
  };
  const timer = setInterval(() => void runNotificationCycle(), 60_000);
  timer.unref();
  void runRetention();
  const retentionTimer = setInterval(() => void runRetention(), 24 * 60 * 60 * 1_000);
  retentionTimer.unref();

  bot.start({ onStart: (info) => {
    logger.info({ username: info.username }, "Bot started");
    void runNotificationCycle();
  }});

  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, "Shutting down");
    clearInterval(timer);
    clearInterval(retentionTimer);
    await bot.stop();
    await stopHealthServer(healthServer);
    await browserClient.close();
    await disconnectPrisma();
    logger.info({ msg: "Shutdown complete" });
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("uncaughtException", (error) => {
    logger.fatal({ error: error.message, stack: error.stack }, "Uncaught exception");
    void shutdown("uncaught");
  });
}
main().catch((error) => { console.error("Failed to start bot:", error); process.exit(1); });

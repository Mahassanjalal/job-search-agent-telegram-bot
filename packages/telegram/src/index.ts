import { getEnv } from "@job-search-bot/config";
import {
  createLogger,
  PrismaJobRepository,
  PrismaUserRepository,
  HttpClient,
  SerpApiJobSource,
  PlaywrightBrowserClient,
  JobicySource,
  RemoteOkSource,
  IndeedSource,
  LinkedInSource,
  RedisCacheRepository,
  PrismaSavedSearchRepository,
  PrismaConversationRepository,
  PrismaUsageRepository,
  disconnectPrisma,
  disconnectRedis,
} from "@job-search-bot/infrastructure";
import { configureGeminiProvider } from "@job-search-bot/agent";
import { WorkflowService } from "@job-search-bot/application";
import { createBot } from "./bot.js";

async function main(): Promise<void> {
  const env = getEnv();
  const logger = createLogger(env.LOG_LEVEL);

  logger.info({ nodeEnv: env.NODE_ENV }, "Starting Job Search Bot");

  // Configure Gemini as the AI model provider
  configureGeminiProvider(env.GEMINI_API_KEY);

  // ── Infrastructure ──
  const jobRepository = new PrismaJobRepository({ logger: logger.child({ module: "job_repo" }) });
  const userRepository = new PrismaUserRepository({ logger: logger.child({ module: "user_repo" }) });
  const httpClient = new HttpClient({ logger: logger.child({ module: "http_client" }) });
  const browserClient = new PlaywrightBrowserClient({
    logger: logger.child({ module: "browser" }),
    headless: env.PLAYWRIGHT_HEADLESS !== "false",
  });
  const cacheRepository = new RedisCacheRepository({ logger: logger.child({ module: "cache" }) });
  const conversationRepository = new PrismaConversationRepository(
    logger.child({ module: "conv_repo" }),
  );
  const savedSearchRepository = new PrismaSavedSearchRepository(
    logger.child({ module: "saved_repo" }),
  );
  const usageRepository = new PrismaUsageRepository(
    logger.child({ module: "usage_repo" }),
  );

  // Job sources: SerpAPI aggregates Google Jobs (LinkedIn, Indeed, Bayt, Glassdoor)
  // for broader coverage and better GCC support, plus the free/public sources.
  const jobSources = [
    new SerpApiJobSource({
      httpClient,
      logger: logger.child({ module: "serpapi" }),
      apiKey: env.SERPAPI_API_KEY ?? "",
    }),
    new JobicySource({
      httpClient,
      logger: logger.child({ module: "jobicy" }),
    }),
    new RemoteOkSource({
      httpClient,
      logger: logger.child({ module: "remoteok" }),
    }),
    new IndeedSource({
      browserClient,
      logger: logger.child({ module: "indeed" }),
    }),
    new LinkedInSource({
      browserClient,
      logger: logger.child({ module: "linkedin" }),
      maxResults: 15,
      maxDetailFetches: 5,
    }),
  ];

  // ── Application ──
  const workflowService = new WorkflowService({
    jobRepository,
    userRepository,
    jobSources,
    cacheRepository,
    conversationRepository,
    savedSearchRepository,
    usageRepository,
    logger: logger.child({ module: "workflow" }),
  });

  // ── Telegram ──
  const bot = createBot({ workflowService, logger: logger.child({ module: "bot" }) });

  // ── Start ──
  bot.start({
    onStart: (botInfo) => {
      logger.info({ username: botInfo.username }, "Bot started");
    },
  });

  // ── Graceful Shutdown ──
  const shutdown = async (signal: string) => {
    logger.info({ signal }, "Shutting down...");
    await bot.stop();
    await browserClient.close();
    await disconnectPrisma();
    await disconnectRedis();
    logger.info({ msg: "Shutdown complete" });
    process.exit(0);
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("uncaughtException", (err) => {
    logger.fatal({ error: err.message, stack: err.stack }, "Uncaught exception");
    void shutdown("uncaught");
  });
}

main().catch((error) => {
  console.error("Failed to start bot:", error);
  process.exit(1);
});

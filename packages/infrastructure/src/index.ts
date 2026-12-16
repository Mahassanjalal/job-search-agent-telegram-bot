// Prisma
export { getPrismaClient, disconnectPrisma } from "./prisma/prisma.client.js";

// Redis
export { getRedisClient, disconnectRedis } from "./redis/redis.client.js";

// HTTP
export { HttpClient } from "./http/http.client.js";
export type { HttpClientDependencies } from "./http/http.client.js";

// Browser
export { PlaywrightBrowserClient } from "./browser/playwright-browser-client.js";
export type { PlaywrightBrowserClientDependencies } from "./browser/playwright-browser-client.js";

// Repositories
export { PrismaJobRepository } from "./repositories/prisma-job.repository.js";
export type { PrismaJobRepositoryDependencies } from "./repositories/prisma-job.repository.js";
export { PrismaUserRepository } from "./repositories/prisma-user.repository.js";
export type { PrismaUserRepositoryDependencies } from "./repositories/prisma-user.repository.js";
export { RedisCacheRepository } from "./repositories/redis-cache.repository.js";
export type { RedisCacheRepositoryDependencies } from "./repositories/redis-cache.repository.js";
export { PrismaSavedSearchRepository } from "./repositories/prisma-saved-search.repository.js";
export { PrismaConversationRepository } from "./repositories/prisma-conversation.repository.js";
export { PrismaUsageRepository } from "./repositories/prisma-usage.repository.js";
export { PrismaNotificationOutboxRepository } from "./repositories/prisma-notification-outbox.repository.js";
export { PrismaDataRetentionRepository } from "./repositories/prisma-data-retention.repository.js";

// Job Sources
export {
  SerpApiJobSource,
  JobicySource,
  RemoteOkSource,
  IndeedSource,
  LinkedInSource,
} from "./job-source/index.js";
export type {
  SerpApiJobSourceDependencies,
  JobicySourceDependencies,
  RemoteOkSourceDependencies,
  IndeedSourceDependencies,
  LinkedInSourceDependencies,
} from "./job-source/index.js";

// Logger
export { createLogger } from "./logger/pino.logger.js";

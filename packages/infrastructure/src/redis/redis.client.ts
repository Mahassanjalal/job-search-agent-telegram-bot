import Redis from "ioredis";
import type { ILogger } from "@job-search-bot/core";

let redis: Redis | undefined;

export function getRedisClient(logger?: ILogger): Redis {
  if (redis === undefined) {
    redis = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", {
      maxRetriesPerRequest: 3,
      retryStrategy(times: number): number | null {
        if (times > 3) return null;
        return Math.min(times * 200, 2000);
      },
    });

    redis.on("error", (err) => {
      logger?.error({ error: err.message }, "Redis connection error");
    });

    redis.on("connect", () => {
      logger?.info({}, "Redis connected");
    });
  }
  return redis;
}

export async function disconnectRedis(): Promise<void> {
  if (redis !== undefined) {
    await redis.quit();
    redis = undefined;
  }
}

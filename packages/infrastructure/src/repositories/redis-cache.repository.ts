import { ok, fail, RedisError } from "@job-search-bot/core";
import type { ICacheRepository, ILogger, Result } from "@job-search-bot/core";
import { getRedisClient } from "../redis/redis.client.js";

export interface RedisCacheRepositoryDependencies {
  readonly logger: ILogger;
}

export class RedisCacheRepository implements ICacheRepository {
  private readonly redis = getRedisClient();

  constructor(_deps: RedisCacheRepositoryDependencies) {
  }

  public async get<T>(key: string): Promise<Result<T | null, RedisError>> {
    try {
      const value = await this.redis.get(key);
      if (value === null) return ok(null);
      const parsed = JSON.parse(value) as T;
      return ok(parsed);
    } catch (error) {
      return fail(
        new RedisError(`Failed to get key: ${key}`, {
          key,
          error: error instanceof Error ? error.message : "Unknown",
        }),
      );
    }
  }

  public async set<T>(key: string, value: T, ttlSeconds: number): Promise<Result<void, RedisError>> {
    try {
      const serialized = JSON.stringify(value);
      await this.redis.setex(key, ttlSeconds, serialized);
      return ok(undefined);
    } catch (error) {
      return fail(
        new RedisError(`Failed to set key: ${key}`, {
          key,
          error: error instanceof Error ? error.message : "Unknown",
        }),
      );
    }
  }

  public async delete(key: string): Promise<Result<void, RedisError>> {
    try {
      await this.redis.del(key);
      return ok(undefined);
    } catch (error) {
      return fail(
        new RedisError(`Failed to delete key: ${key}`, {
          key,
          error: error instanceof Error ? error.message : "Unknown",
        }),
      );
    }
  }

  public async exists(key: string): Promise<Result<boolean, RedisError>> {
    try {
      const result = await this.redis.exists(key);
      return ok(result === 1);
    } catch (error) {
      return fail(
        new RedisError(`Failed to check key existence: ${key}`, {
          key,
          error: error instanceof Error ? error.message : "Unknown",
        }),
      );
    }
  }
}

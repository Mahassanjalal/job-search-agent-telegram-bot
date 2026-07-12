import type { Result } from "../types/result.js";
import type { RedisError } from "../errors/infrastructure-error.js";

export interface ICacheRepository {
  get<T>(key: string): Promise<Result<T | null, RedisError>>;
  set<T>(key: string, value: T, ttlSeconds: number): Promise<Result<void, RedisError>>;
  delete(key: string): Promise<Result<void, RedisError>>;
  exists(key: string): Promise<Result<boolean, RedisError>>;
}

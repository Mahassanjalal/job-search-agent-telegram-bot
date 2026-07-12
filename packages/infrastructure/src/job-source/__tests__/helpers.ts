import { ok, fail } from "@job-search-bot/core";
import type { IHttpClient, ILogger, Result, HttpError } from "@job-search-bot/core";

export function createMockLogger(): ILogger {
  return {
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
    debug: () => undefined,
    fatal: () => undefined,
    child: () => createMockLogger(),
  };
}

export function createMockHttpClient(response: unknown): IHttpClient {
  return {
    request: async <T>(): Promise<Result<T, HttpError>> => ok(response) as Result<T, HttpError>,
    get: async <T>(): Promise<Result<T, HttpError>> => ok(response) as Result<T, HttpError>,
    post: async <T>(): Promise<Result<T, HttpError>> => ok(response) as Result<T, HttpError>,
  };
}

export function createFailingHttpClient(): IHttpClient {
  return {
    request: async <T>(): Promise<Result<T, HttpError>> => fail({ message: "network error" } as HttpError),
    get: async <T>(): Promise<Result<T, HttpError>> => fail({ message: "network error" } as HttpError),
    post: async <T>(): Promise<Result<T, HttpError>> => fail({ message: "network error" } as HttpError),
  };
}

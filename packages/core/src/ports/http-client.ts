import type { Result } from "../types/result.js";
import type { HttpError } from "../errors/infrastructure-error.js";

export interface HttpRequestOptions {
  readonly method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
  readonly url: string;
  readonly headers?: Record<string, string>;
  readonly body?: unknown;
  readonly timeout?: number;
  readonly retryCount?: number;
}

export interface IHttpClient {
  request<T>(options: HttpRequestOptions): Promise<Result<T, HttpError>>;
  get<T>(url: string, headers?: Record<string, string>): Promise<Result<T, HttpError>>;
  post<T>(url: string, body: unknown, headers?: Record<string, string>): Promise<Result<T, HttpError>>;
}

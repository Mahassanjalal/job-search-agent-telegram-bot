import fetch, { type RequestInit, type Response } from "node-fetch";
import { ok, fail, HttpError } from "@job-search-bot/core";
import type { IHttpClient, HttpRequestOptions, ILogger, Result } from "@job-search-bot/core";

export interface HttpClientDependencies {
  readonly logger: ILogger;
}

export class HttpClient implements IHttpClient {
  private readonly deps: HttpClientDependencies;

  constructor(deps: HttpClientDependencies) {
    this.deps = deps;
  }

  public async request<T>(options: HttpRequestOptions): Promise<Result<T, HttpError>> {
    const { method, url, headers, body, timeout = 30_000 } = options;

    this.deps.logger.info({ method, url }, "HttpClient.request");

    try {
      const init: RequestInit = {
        method,
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        signal: AbortSignal.timeout(timeout),
      };

      if (body !== undefined && method !== "GET") {
        init.body = JSON.stringify(body);
      }

      const response: Response = await fetch(url, init);
      const responseBody = await response.text();

      if (!response.ok) {
        const error = new HttpError(
          `HTTP ${response.status}: ${response.statusText}`,
          { url, statusCode: response.status, method },
          response.status,
          response.status >= 500,
        );
        this.deps.logger.error({ url, statusCode: response.status, body: responseBody }, "HttpClient request failed");
        return fail(error);
      }

      const parsed = JSON.parse(responseBody) as T;
      return ok(parsed);
    } catch (error) {
      const httpError = new HttpError(
        error instanceof Error ? error.message : "Unknown HTTP error",
        { url, method },
        0,
        true,
      );
      this.deps.logger.error({ url, error: httpError.message }, "HttpClient request error");
      return fail(httpError);
    }
  }

  public async get<T>(url: string, headers?: Record<string, string>): Promise<Result<T, HttpError>> {
    return this.request<T>({ method: "GET", url, headers: headers ?? {} });
  }

  public async post<T>(url: string, body: unknown, headers?: Record<string, string>): Promise<Result<T, HttpError>> {
    return this.request<T>({ method: "POST", url, headers: headers ?? {}, body });
  }
}

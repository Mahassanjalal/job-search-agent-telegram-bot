import fetch, { type RequestInit, type Response } from "node-fetch";
import { ok, fail, HttpError } from "@job-search-bot/core";
import type { IHttpClient, HttpRequestOptions, ILogger, Result } from "@job-search-bot/core";

export interface HttpClientDependencies {
  readonly logger: ILogger;
}

// Some job-board APIs (Jobicy, RemoteOK) reject requests with no/empty User-Agent
// or a JSON Content-Type on GET, and return HTML/JSON that trips strict parsers.
function safeUrl(raw: string): string {
  try {
    const parsed = new URL(raw);
    return parsed.origin + parsed.pathname;
  } catch {
    return "[invalid-url]";
  }
}

const DEFAULT_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  Accept: "application/json, text/plain, */*",
};

export class HttpClient implements IHttpClient {
  private readonly deps: HttpClientDependencies;

  constructor(deps: HttpClientDependencies) {
    this.deps = deps;
  }

  public async request<T>(options: HttpRequestOptions): Promise<Result<T, HttpError>> {
    const { method, url, headers, body, timeout = 30_000 } = options;

    const logUrl = safeUrl(url);
    this.deps.logger.info({ method, url: logUrl }, "HttpClient.request START");

    const startedAt = Date.now();
    try {
      const init: RequestInit = {
        method,
        headers: {
          ...DEFAULT_HEADERS,
          // Only set JSON Content-Type when we actually send a body. Setting it on
          // GET requests makes some job APIs return 400.
          ...(body !== undefined && method !== "GET"
            ? { "Content-Type": "application/json" }
            : {}),
          ...headers,
        },
        // node-fetch v3 handles timeouts via its own `timeout` option (ms), not AbortSignal.
        // It isn't in the DOM RequestInit type, so we add it after construction.
        ...({ timeout } as Partial<RequestInit>),
      };

      if (body !== undefined && method !== "GET") {
        init.body = JSON.stringify(body);
        // Request bodies may contain user search criteria or credentials; never log them.
      }

      const response: Response = await fetch(url, init);
      const responseBody = await response.text();
      const durationMs = Date.now() - startedAt;

      if (!response.ok) {
        const error = new HttpError(
          `HTTP ${response.status}: ${response.statusText}`,
          { url: logUrl, statusCode: response.status, method },
          response.status,
          response.status >= 500,
        );
        this.deps.logger.error({ url: logUrl, statusCode: response.status }, "HttpClient request failed");
        return fail(error);
      }

      // APIs may return empty bodies on success; tolerate that.
      if (responseBody.trim() === "") {
        this.deps.logger.info(
          { url: logUrl, statusCode: response.status, durationMs },
          "HttpClient.request OK",
        );
        return ok({} as T);
      }

      try {
        const parsed = JSON.parse(responseBody) as T;
        this.deps.logger.info(
          { url: logUrl, statusCode: response.status, durationMs },
          "HttpClient.request OK",
        );
        return ok(parsed);
      } catch {
        this.deps.logger.warn(
          { url: logUrl, statusCode: response.status, durationMs },
          "HttpClient.request returned non-JSON body",
        );
        return fail(new HttpError("Invalid JSON response", { url: logUrl, method }, response.status, false));
      }
    } catch (error) {
      const httpError = new HttpError(
        error instanceof Error ? error.message : "Unknown HTTP error",
        { url: logUrl, method },
        0,
        true,
      );
      this.deps.logger.error({ url: logUrl, error: httpError.message }, "HttpClient request error");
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

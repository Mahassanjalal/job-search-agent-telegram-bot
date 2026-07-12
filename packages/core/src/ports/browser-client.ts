import type { Result } from "../types/result.js";
import type { HttpError } from "../errors/infrastructure-error.js";

export interface BrowserFetchOptions {
  readonly timeout?: number;
  readonly waitForSelector?: string;
  readonly headers?: Record<string, string>;
}

export interface IBrowserClient {
  fetchPageHtml(url: string, options?: BrowserFetchOptions): Promise<Result<string, HttpError>>;
  close(): Promise<void>;
}

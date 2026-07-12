import { chromium, type Browser } from "playwright";
import { ok, fail, HttpError } from "@job-search-bot/core";
import type { IBrowserClient, ILogger, BrowserFetchOptions, Result } from "@job-search-bot/core";

export interface PlaywrightBrowserClientDependencies {
  readonly logger: ILogger;
  readonly headless?: boolean;
}

export class PlaywrightBrowserClient implements IBrowserClient {
  private readonly deps: PlaywrightBrowserClientDependencies;
  private browser: Browser | undefined;

  constructor(deps: PlaywrightBrowserClientDependencies) {
    this.deps = deps;
  }

  public async fetchPageHtml(url: string, options?: BrowserFetchOptions): Promise<Result<string, HttpError>> {
    this.deps.logger.info({ url, waitForSelector: options?.waitForSelector }, "PlaywrightBrowserClient.fetchPageHtml");

    try {
      const browser = await this.getBrowser();
      const context = await browser.newContext({
        userAgent:
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        viewport: { width: 1920, height: 1080 },
      });

      const page = await context.newPage();
      await page.goto(url, { waitUntil: "networkidle", timeout: options?.timeout ?? 30_000 });

      if (options?.waitForSelector) {
        await page.waitForSelector(options.waitForSelector, { timeout: 10_000, state: "attached" });
      }

      const html = await page.content();
      await context.close();

      return ok(html);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Browser fetch failed";
      this.deps.logger.error({ url, error: message }, "PlaywrightBrowserClient.fetchPageHtml failed");
      return fail(new HttpError(message, { url }, 0, true));
    }
  }

  public async close(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = undefined;
    }
  }

  private async getBrowser(): Promise<Browser> {
    if (!this.browser) {
      this.browser = await chromium.launch({ headless: this.deps.headless ?? true });
    }
    return this.browser;
  }
}

import { describe, it, expect } from "vitest";
import { ok } from "@job-search-bot/core";
import { LinkedInSource } from "../linkedin-source.js";
import { createMockLogger } from "./helpers.js";
import type { IBrowserClient, JobSearchCriteria } from "@job-search-bot/core";

function createMockBrowserClient(responses: Record<string, string>): IBrowserClient {
  return {
    fetchPageHtml: async (url: string) => ok(responses[url] ?? ""),
    close: async () => undefined,
  };
}

describe("LinkedInSource", () => {
  const criteria: JobSearchCriteria = {
    query: "software engineer",
    skills: ["typescript"],
    remote: true,
    page: 0,
    limit: 20,
  };

  const searchUrl = "https://www.linkedin.com/jobs/search/?keywords=software+engineer&f_WT=2&start=0";
  const detailUrl = "https://www.linkedin.com/jobs/view/12345/";

  const searchHtml = `
    <html>
      <body>
        <ul class="jobs-search__results-list">
          <li data-occludable-job-id="12345">
            <a class="base-card__full-link" href="${detailUrl}"></a>
            <h3 class="base-search-card__title">Software Engineer</h3>
            <h4 class="base-search-card__subtitle">LinkedIn Corp</h4>
            <span class="job-search-card__location">San Francisco, CA</span>
            <time datetime="2024-06-15"></time>
          </li>
        </ul>
      </body>
    </html>
  `;

  const detailHtml = `
    <html>
      <body>
        <div class="description__text">
          <div class="show-more-less-html__markup">
            <p>We are looking for a software engineer.</p>
          </div>
        </div>
      </body>
    </html>
  `;

  it("parses job cards and fetches detail descriptions", async () => {
    const source = new LinkedInSource({
      browserClient: createMockBrowserClient({ [searchUrl]: searchHtml, [detailUrl]: detailHtml }),
      logger: createMockLogger(),
      maxResults: 15,
      maxDetailFetches: 5,
    });
    const result = await source.search(criteria);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.jobs).toHaveLength(1);
    const job = result.value.jobs[0]!;
    expect(job.title).toBe("Software Engineer");
    expect(job.company).toBe("LinkedIn Corp");
    expect(job.source).toBe("linkedin");
    expect(job.remote).toBe(false);
    expect(job.description).toContain("looking for a software engineer");
    expect(job.url).toBe(detailUrl);
    expect(job.id).toMatch(/^linkedin_[a-f0-9]{16}$/);
  });

  it("returns empty result when no cards are found", async () => {
    const source = new LinkedInSource({
      browserClient: createMockBrowserClient({ [searchUrl]: "<html><body></body></html>" }),
      logger: createMockLogger(),
    });
    const result = await source.search(criteria);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.jobs).toHaveLength(0);
  });
});

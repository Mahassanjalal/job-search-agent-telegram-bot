import { describe, it, expect } from "vitest";
import { ok } from "@job-search-bot/core";
import { IndeedSource } from "../indeed-source.js";
import { createMockLogger } from "./helpers.js";
import type { IBrowserClient, JobSearchCriteria } from "@job-search-bot/core";

function createMockBrowserClient(html: string): IBrowserClient {
  return {
    fetchPageHtml: async () => ok(html),
    close: async () => undefined,
  };
}

describe("IndeedSource", () => {
  const criteria: JobSearchCriteria = {
    query: "software engineer",
    skills: ["javascript"],
    remote: true,
    page: 0,
    limit: 20,
  };

  const sampleHtml = `
    <html>
      <body>
        <div id="resultsCol">
          <div class="job_seen_beacon" data-jk="abc123">
            <h2><a href="/viewjob?jk=abc123"><span>Software Engineer</span></a></h2>
            <span data-testid="company-name">Tech Corp</span>
            <div data-testid="job-location">Remote</div>
            <div data-testid="job-summary">Build scalable web apps.</div>
            <span data-testid="job-age">2 days ago</span>
          </div>
          <div class="job_seen_beacon" data-jk="def456">
            <h2><a href="/viewjob?jk=def456"><span>Senior Developer</span></a></h2>
            <span data-testid="company-name">Another Company</span>
            <div data-testid="job-location">New York, NY</div>
            <div data-testid="job-summary">Work on distributed systems.</div>
            <span data-testid="job-age">Today</span>
            <span class="salary-snippet-container">$120k - $150k a year</span>
          </div>
        </div>
      </body>
    </html>
  `;

  it("parses job cards from HTML", async () => {
    const source = new IndeedSource({ browserClient: createMockBrowserClient(sampleHtml), logger: createMockLogger() });
    const result = await source.search(criteria);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.jobs).toHaveLength(2);
    expect(result.value.source).toBe("indeed");

    const first = result.value.jobs[0]!;
    expect(first.title).toBe("Software Engineer");
    expect(first.company).toBe("Tech Corp");
    expect(first.remote).toBe(true);
    expect(first.url).toBe("https://www.indeed.com/viewjob?jk=abc123");
    expect(first.id).toMatch(/^indeed_[a-f0-9]{16}$/);

    const second = result.value.jobs[1]!;
    expect(second.title).toBe("Senior Developer");
    expect(second.company).toBe("Another Company");
    expect(second.location.city).toBe("New York");
    expect(second.salary).toEqual({ min: 120000, max: 150000, currency: "USD" });
  });

  it("returns empty result when no cards are found", async () => {
    const source = new IndeedSource({ browserClient: createMockBrowserClient("<html><body></body></html>"), logger: createMockLogger() });
    const result = await source.search(criteria);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.jobs).toHaveLength(0);
  });
});

import { describe, it, expect } from "vitest";
import { RemoteOkSource } from "../remoteok-source.js";
import { createMockHttpClient, createMockLogger } from "./helpers.js";
import type { JobSearchCriteria } from "@job-search-bot/core";

describe("RemoteOkSource", () => {
  const criteria: JobSearchCriteria = {
    query: "react",
    skills: ["react"],
    remote: true,
    page: 0,
    limit: 20,
  };

  it("returns empty result when API returns empty array", async () => {
    const source = new RemoteOkSource({ httpClient: createMockHttpClient([]), logger: createMockLogger() });
    const result = await source.search(criteria);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.jobs).toHaveLength(0);
    expect(result.value.source).toBe("remoteok");
  });

  it("maps API items to Job entities with stable ids", async () => {
    const source = new RemoteOkSource({
      httpClient: createMockHttpClient([
        { legal: "legal text" },
        {
          id: "123",
          position: "Senior Frontend Engineer",
          company: "Remote Co",
          description: "Build things with React.",
          url: "https://remoteok.com/remote-jobs/123",
          apply_url: "https://remoteok.com/apply/123",
          location: "Worldwide",
          salary: "$80k - $120k",
          tags: ["react", "javascript", "remote"],
          date: "1718380800",
        },
      ]),
      logger: createMockLogger(),
    });
    const result = await source.search(criteria);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.jobs).toHaveLength(1);

    const job = result.value.jobs[0]!;
    expect(job.title).toBe("Senior Frontend Engineer");
    expect(job.company).toBe("Remote Co");
    expect(job.source).toBe("remoteok");
    expect(job.remote).toBe(true);
    expect(job.url).toBe("https://remoteok.com/apply/123");
    expect(job.id).toMatch(/^remoteok_[a-f0-9]{16}$/);
    expect(job.skills).toContain("react");
    expect(job.salary).toEqual({ min: 80000, max: 120000, currency: "USD" });
  });

  it("filters out malformed items without title or company", async () => {
    const source = new RemoteOkSource({
      httpClient: createMockHttpClient([
        { id: "1", position: "", company: "" },
        { id: "2", position: "Valid Job", company: "Valid Co" },
      ]),
      logger: createMockLogger(),
    });
    const result = await source.search(criteria);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.jobs).toHaveLength(1);
    expect(result.value.jobs[0]!.title).toBe("Valid Job");
  });
});

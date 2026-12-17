import { describe, expect, it, vi } from "vitest";
import { ok, createJob, createUserProfile } from "@job-search-bot/core";
import { JobSearchService } from "./job-search.service.js";

describe("JobSearchService candidate constraints", () => {
  it("applies profile sponsorship requirements and returns factor-level explanations", async () => {
    const profile = createUserProfile({
      userId: "u1", telegramChatId: "c1", skills: ["typescript"], experience: "8 years",
      preferredSalary: { min: 6_000, max: 9_000, currency: "SAR" },
      preferredRemote: false, maxSearchDistance: 50, visaSponsorship: true,
      language: "en", companyPriorities: [], notificationEnabled: false, searchInterval: "manual",
    });
    const job = createJob({
      id: "job-1", title: "Senior Engineer", company: "Example", description: "TypeScript role",
      url: "https://example.com/job-1", location: { city: "Riyadh", country: "SA", remote: false },
      employmentType: "full-time", skills: ["typescript"], experience: "5 years",
      postedAt: new Date().toISOString(), source: "fixture", companyPriority: 0,
      visaSponsorship: false, visaSponsorshipStatus: "unknown", language: "en",
    });
    let criteria: Record<string, unknown> | undefined;
    const jobRepository = {
      search: vi.fn(async (value) => {
        criteria = value as unknown as Record<string, unknown>;
        return ok({ jobs: [job], total: 1, page: 0, totalPages: 1 });
      }),
    };
    const userRepository = { findById: vi.fn(async () => ok(profile)) };
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
    const service = new JobSearchService({
      jobRepository: jobRepository as never,
      userRepository: userRepository as never,
      logger: logger as never,
    });

    const result = await service.searchJobs({ userId: "u1", query: "engineer", maxResults: 10 });

    expect(criteria?.visaSponsorship).toBe(true);
    expect(criteria?.salary).toEqual({ min: 6_000, max: 9_000, currency: "SAR" });
    expect(result.jobs[0]?.visaSponsorshipStatus).toBe("unknown");
    expect(result.jobs[0]?.rankingFactors?.visaSponsorshipFit).toBe(0.5);
    expect(result.jobs[0]?.rankingFactors?.skillsMatch).toBe(1);
  });
});

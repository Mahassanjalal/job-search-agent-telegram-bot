import { describe, expect, it } from "vitest";
import { formatJobSearchResults } from "./markdown.formatter.js";

describe("formatJobSearchResults ranking transparency", () => {
  it("shows factor-level fit and never labels unknown sponsorship as confirmed", () => {
    const result = formatJobSearchResults([{
      id: "job-1",
      title: "Senior TypeScript Engineer",
      company: "Example Co",
      location: "Riyadh, SA",
      employmentType: "full-time",
      url: "https://example.com/jobs/1",
      score: 0.82,
      postedAt: "2026-12-16T00:00:00.000Z",
      visaSponsorshipStatus: "unknown",
      rankingFactors: {
        skillsMatch: 0.8, experienceMatch: 1, salaryFit: 0.5, locationFit: 1,
        remoteFit: 0.5, companyPriority: 0.5, recency: 1, employmentTypeFit: 1,
        visaSponsorshipFit: 0.5, languageFit: 1,
      },
    }], { page: 0, pageSize: 10, total: 1 });
    expect(result.text).toContain("Sponsorship: unverified");
    expect(result.text).not.toContain("Sponsorship: source-confirmed");
    expect(result.text).toContain("skills 80%");
    expect(result.text).toContain("experience 100%");
  });
});

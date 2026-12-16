import { describe, expect, it } from "vitest";
import { JobSearchRequestDtoSchema } from "./job-search.dto.js";

describe("JobSearchRequestDtoSchema", () => {
  it("normalizes currencies and accepts valid bounded criteria", () => {
    const result = JobSearchRequestDtoSchema.parse({
      userId: "u1", query: "Senior backend engineer", skills: ["TypeScript"],
      salaryMin: 5_000, salaryMax: 10_000, salaryCurrency: "sar", postedWithinDays: 30,
    });
    expect(result.salaryCurrency).toBe("SAR");
  });

  it("rejects excessive input sizes, invalid currency and unexpected planner fields", () => {
    expect(JobSearchRequestDtoSchema.safeParse({ userId: "u", query: "x".repeat(201) }).success).toBe(false);
    expect(JobSearchRequestDtoSchema.safeParse({ userId: "u", skills: Array.from({ length: 31 }, () => "node") }).success).toBe(false);
    expect(JobSearchRequestDtoSchema.safeParse({ userId: "u", salaryCurrency: "US$" }).success).toBe(false);
    expect(JobSearchRequestDtoSchema.safeParse({ userId: "u", isAdmin: true }).success).toBe(false);
  });
});

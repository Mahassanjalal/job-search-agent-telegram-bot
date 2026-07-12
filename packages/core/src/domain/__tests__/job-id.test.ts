import { describe, it, expect } from "vitest";
import { createStableJobId, createJobDedupeKey, dedupeJobs, normalizeText, normalizeUrl } from "../job-id";
import type { Job } from "../job";

function makeJob(overrides: Partial<Job> = {}): Job {
  return {
    id: "remoteok_abc",
    title: "Senior Software Engineer",
    company: "Acme Corp",
    description: "desc",
    url: "https://remoteok.com/remote-jobs/12345",
    location: { city: "Remote", country: "US", remote: true },
    employmentType: "full-time",
    skills: [],
    postedAt: "2024-06-15T10:00:00.000Z",
    source: "remoteok",
    companyPriority: 0,
    visaSponsorship: false,
    language: "en",
    remote: true,
    ...overrides,
  };
}

describe("createStableJobId", () => {
  it("generates the same id for identical inputs", () => {
    const input = {
      source: "remoteok",
      title: "Senior Software Engineer",
      company: "Acme Corp",
      postedAt: "2024-06-15T10:00:00.000Z",
      url: "https://remoteok.com/remote-jobs/12345",
    };
    expect(createStableJobId(input)).toBe(createStableJobId(input));
  });

  it("ignores case and special characters in title and company", () => {
    const a = createStableJobId({
      source: "remoteok",
      title: "Senior Software Engineer!",
      company: "Acme  Corp.",
      postedAt: "2024-06-15T10:00:00.000Z",
      url: "https://remoteok.com/remote-jobs/12345",
    });
    const b = createStableJobId({
      source: "remoteok",
      title: "senior software engineer",
      company: "acme corp",
      postedAt: "2024-06-15T10:00:00.000Z",
      url: "https://remoteok.com/remote-jobs/12345",
    });
    expect(a).toBe(b);
  });

  it("produces different ids for different sources", () => {
    const a = createStableJobId({
      source: "remoteok",
      title: "Engineer",
      company: "Acme",
      postedAt: "2024-06-15T10:00:00.000Z",
      url: "https://remoteok.com/remote-jobs/12345",
    });
    const b = createStableJobId({
      source: "indeed",
      title: "Engineer",
      company: "Acme",
      postedAt: "2024-06-15T10:00:00.000Z",
      url: "https://remoteok.com/remote-jobs/12345",
    });
    expect(a).not.toBe(b);
  });

  it("produces different ids for different dates", () => {
    const a = createStableJobId({
      source: "remoteok",
      title: "Engineer",
      company: "Acme",
      postedAt: "2024-06-15T10:00:00.000Z",
      url: "https://remoteok.com/remote-jobs/12345",
    });
    const b = createStableJobId({
      source: "remoteok",
      title: "Engineer",
      company: "Acme",
      postedAt: "2024-06-16T10:00:00.000Z",
      url: "https://remoteok.com/remote-jobs/12345",
    });
    expect(a).not.toBe(b);
  });

  it("ignores URL query parameters and hashes", () => {
    const a = createStableJobId({
      source: "remoteok",
      title: "Engineer",
      company: "Acme",
      postedAt: "2024-06-15T10:00:00.000Z",
      url: "https://remoteok.com/remote-jobs/12345?utm_source=foo",
    });
    const b = createStableJobId({
      source: "remoteok",
      title: "Engineer",
      company: "Acme",
      postedAt: "2024-06-15T10:00:00.000Z",
      url: "https://remoteok.com/remote-jobs/12345",
    });
    expect(a).toBe(b);
  });
});

describe("normalizeText", () => {
  it("lowercases, trims, and removes special characters", () => {
    expect(normalizeText("  Senior   Software Engineer!!!  ")).toBe("senior software engineer");
  });
});

describe("normalizeUrl", () => {
  it("returns hostname and pathname without query string", () => {
    expect(normalizeUrl("https://remoteok.com/remote-jobs/12345?utm_source=foo")).toBe("remoteok.com/remote-jobs/12345");
  });

  it("handles invalid URLs gracefully", () => {
    expect(normalizeUrl("not-a-url")).toBe("not-a-url");
  });
});

describe("createJobDedupeKey", () => {
  it("ignores the source so the same posting across providers matches", () => {
    const a = createJobDedupeKey({
      source: "remoteok",
      title: "Engineer",
      company: "Acme",
      postedAt: "2024-06-15T10:00:00.000Z",
      url: "https://remoteok.com/remote-jobs/12345",
    });
    const b = createJobDedupeKey({
      source: "linkedin",
      title: "Engineer",
      company: "Acme",
      postedAt: "2024-06-15T10:00:00.000Z",
      url: "https://remoteok.com/remote-jobs/12345",
    });
    expect(a).toBe(b);
  });

  it("falls back to a title+company+date signature when URLs are not comparable", () => {
    const a = createJobDedupeKey({
      source: "indeed",
      title: "Senior Engineer!",
      company: "Acme  Corp.",
      postedAt: "2024-06-15T10:00:00.000Z",
      url: "",
    });
    const b = createJobDedupeKey({
      source: "linkedin",
      title: "senior engineer",
      company: "acme corp",
      postedAt: "2024-06-15T10:00:00.000Z",
      url: "not-a-url",
    });
    expect(a).toBe(b);
  });

  it("treats different dates as distinct jobs when the URL is not comparable", () => {
    const a = createJobDedupeKey({
      source: "remoteok",
      title: "Engineer",
      company: "Acme",
      postedAt: "2024-06-15T10:00:00.000Z",
      url: "not-a-url",
    });
    const b = createJobDedupeKey({
      source: "remoteok",
      title: "Engineer",
      company: "Acme",
      postedAt: "2024-06-16T10:00:00.000Z",
      url: "not-a-url",
    });
    expect(a).not.toBe(b);
  });
});

describe("dedupeJobs", () => {
  it("removes cross-source duplicates, keeping the first occurrence", () => {
    const jobs = [
      makeJob({ id: "remoteok_1", source: "remoteok", url: "https://remoteok.com/remote-jobs/12345" }),
      makeJob({ id: "linkedin_1", source: "linkedin", url: "https://remoteok.com/remote-jobs/12345" }),
      makeJob({ id: "indeed_1", source: "indeed", url: "https://indeed.com/viewjob/999" }),
    ];
    const result = dedupeJobs(jobs);
    expect(result).toHaveLength(2);
    expect(result[0]!.id).toBe("remoteok_1");
  });

  it("preserves distinct jobs", () => {
    const jobs = [
      makeJob({ id: "a", source: "remoteok", url: "https://remoteok.com/remote-jobs/1" }),
      makeJob({ id: "b", source: "indeed", url: "https://indeed.com/viewjob/2" }),
    ];
    expect(dedupeJobs(jobs)).toHaveLength(2);
  });

  it("collapses same job with non-comparable URLs via the title+company signature", () => {
    const jobs = [
      makeJob({ id: "i", source: "indeed", title: "Senior Engineer", company: "Acme", url: "not-a-url" }),
      makeJob({ id: "l", source: "linkedin", title: "senior engineer", company: "Acme", url: "not-a-url" }),
    ];
    expect(dedupeJobs(jobs)).toHaveLength(1);
  });
});

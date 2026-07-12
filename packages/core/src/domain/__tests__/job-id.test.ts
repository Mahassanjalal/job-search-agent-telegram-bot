import { describe, it, expect } from "vitest";
import { createStableJobId, normalizeText, normalizeUrl } from "../job-id";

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

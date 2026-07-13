import { describe, it, expect } from "vitest";
import {
  escapeMarkdownV2,
  formatJobSearchResults,
  buildResultsKeyboard,
} from "./markdown.formatter.js";
import type { JobEntryDto } from "@job-search-bot/application";

function makeJob(overrides: Partial<JobEntryDto> = {}): JobEntryDto {
  return {
    id: "j1",
    title: "Senior React Developer",
    company: "Acme",
    location: "Dubai, AE",
    employmentType: "Full-time",
    url: "https://example.com/job/1",
    score: 0.92,
    postedAt: "2024-06-15T10:00:00.000Z",
    salary: "15k-20k AED",
    ...overrides,
  };
}

describe("escapeMarkdownV2", () => {
  it("escapes special characters", () => {
    expect(escapeMarkdownV2("a.b*c")).toBe("a\\.b\\*c");
  });
});

describe("formatJobSearchResults", () => {
  it("renders a compact entry with match bar and apply link", () => {
    const out = formatJobSearchResults([makeJob()], { page: 0, pageSize: 10, total: 1, query: "react" });
    expect(out.text).toContain("*Senior React Developer*");
    expect(out.text).toContain("Acme");
    expect(out.text).toContain("⭐ 92% █████████░");
    expect(out.text).toContain("[Apply](https://example.com/job/1)");
    expect(out.text).toContain("showing 1");
    expect(out.text).toContain("of 1");
    expect(out.totalPages).toBe(1);
  });

  it("escapes markdown-significant characters in titles/companies", () => {
    const out = formatJobSearchResults(
      [makeJob({ title: "Engineer (Backend)", company: "Acme. Inc" })],
      { page: 0, pageSize: 10, total: 1 },
    );
    expect(out.text).not.toContain("Engineer (Backend)");
    expect(out.text).toContain("Engineer \\(Backend\\)");
    expect(out.text).toContain("Acme\\. Inc");
  });

  it("omits the match line and apply link when score/url absent", () => {
    const out = formatJobSearchResults(
      [makeJob({ score: undefined, url: "", applyUrl: undefined })],
      { page: 0, pageSize: 10, total: 1 },
    );
    expect(out.text).not.toContain("⭐");
    expect(out.text).not.toContain("[Apply]");
  });

  it("slices the correct page for a 50-result set at page size 10", () => {
    const jobs = Array.from({ length: 50 }, (_, i) =>
      makeJob({ id: `j${i}`, title: `Job ${i + 1}`, score: (i % 10) / 10, url: `https://example.com/job/${i + 1}` }),
    );
    const page1 = formatJobSearchResults(jobs, { page: 0, pageSize: 10, total: 50 });
    const page2 = formatJobSearchResults(jobs, { page: 1, pageSize: 10, total: 50 });
    const page5 = formatJobSearchResults(jobs, { page: 4, pageSize: 10, total: 50 });

    expect(page1.totalPages).toBe(5);
    expect(page1.text).toContain("Job 1");
    expect(page1.text).not.toContain("Job 11");
    expect(page2.text).toContain("Job 11");
    expect(page5.text).toContain("Job 50");
    expect(page5.text).toContain("Page 5/5");
  });

  it("clamps out-of-range pages", () => {
    const jobs = Array.from({ length: 5 }, (_, i) => makeJob({ id: `j${i}`, title: `Job ${i + 1}` }));
    const out = formatJobSearchResults(jobs, { page: 99, pageSize: 10, total: 5 });
    expect(out.page).toBe(0);
  });

  it("shows a friendly empty message for no results", () => {
    const out = formatJobSearchResults([], { page: 0, pageSize: 10, total: 0 });
    expect(out.text).toContain("No jobs found");
  });

  it("pages by the jobs actually returned, not the raw DB total", () => {
    // DB may report a large total, but pagination must follow the returned set
    // (12 jobs) so later pages are not empty.
    const jobs = Array.from({ length: 12 }, (_, i) =>
      makeJob({ id: `j${i}`, title: `Job ${i + 1}`, url: `https://example.com/${i}` }),
    );
    const page1 = formatJobSearchResults(jobs, { page: 0, pageSize: 10, total: 500 });
    const page2 = formatJobSearchResults(jobs, { page: 1, pageSize: 10, total: 500 });
    const page3 = formatJobSearchResults(jobs, { page: 2, pageSize: 10, total: 500 });

    expect(page1.totalPages).toBe(2);
    expect(page1.text).toContain("Job 1");
    expect(page1.text).toContain("Job 10");
    expect(page1.text).not.toContain("Job 11");
    expect(page2.text).toContain("Job 11");
    expect(page2.text).toContain("Job 12");
    // No third page exists; requesting it clamps to the last real page.
    expect(page3.page).toBe(1);
    expect(page3.text).toContain("Job 11");
  });

});

describe("buildResultsKeyboard", () => {
  it("returns undefined for a single page", () => {
    expect(buildResultsKeyboard(0, 1)).toBeUndefined();
  });

  it("returns only Next on the first page", () => {
    const kb = buildResultsKeyboard(0, 5);
    expect(kb).toBeDefined();
    const text = JSON.stringify(kb?.inline_keyboard ?? []);
    expect(text).toContain("pg:next:0");
    expect(text).not.toContain("pg:prev");
  });

  it("returns only Prev on the last page", () => {
    const kb = buildResultsKeyboard(4, 5);
    const text = JSON.stringify(kb?.inline_keyboard ?? []);
    expect(text).toContain("pg:prev:4");
    expect(text).not.toContain("pg:next");
  });

  it("returns both buttons in the middle", () => {
    const kb = buildResultsKeyboard(2, 5);
    const text = JSON.stringify(kb?.inline_keyboard ?? []);
    expect(text).toContain("pg:prev:2");
    expect(text).toContain("pg:next:2");
  });
});

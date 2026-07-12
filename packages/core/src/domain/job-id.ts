import { createHash } from "node:crypto";
import type { Job } from "./job.js";

export interface StableJobIdInput {
  readonly source: string;
  readonly title: string;
  readonly company: string;
  readonly postedAt: string;
  readonly url: string;
}

export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}${parsed.pathname}`.toLowerCase().replace(/\/+$/, "");
  } catch {
    return url.toLowerCase().trim();
  }
}

export function createStableJobId(input: StableJobIdInput): string {
  const date = input.postedAt.split("T")[0];
  const key = `${input.source}:${normalizeText(input.title)}:${normalizeText(input.company)}:${date}:${normalizeUrl(input.url)}`;
  const hash = createHash("sha256").update(key).digest("hex").slice(0, 16);
  return `${input.source}_${hash}`;
}

/**
 * A source-agnostic dedupe key for a job. Unlike createStableJobId (which is
 * unique per source), this ignores the source, so the same posting scraped
 * from LinkedIn and Indeed collapses to a single record.
 *
 * Strategy: prefer an exact normalized URL match (the apply URL is shared across
 * boards); fall back to a title+company+date signature for sources whose URLs
 * differ but represent the same role.
 */
export function createJobDedupeKey(input: StableJobIdInput): string {
  const date = input.postedAt.split("T")[0];
  const url = normalizeUrl(input.url);
  if (url && url !== "not-a-url") {
    return `url:${url}`;
  }
  return `sig:${normalizeText(input.title)}:${normalizeText(input.company)}:${date}`;
}

/**
 * Drops duplicate jobs across all sources. Keeps the first occurrence of each
 * dedupe key; later copies (same job from another provider) are removed. Order
 * is preserved.
 */
export function dedupeJobs(jobs: readonly Job[]): Job[] {
  const seen = new Set<string>();
  const result: Job[] = [];
  for (const job of jobs) {
    const key = createJobDedupeKey({
      source: job.source,
      title: job.title,
      company: job.company,
      postedAt: job.postedAt,
      url: job.url,
    });
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(job);
  }
  return result;
}

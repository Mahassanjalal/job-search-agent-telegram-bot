import { createHash } from "node:crypto";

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

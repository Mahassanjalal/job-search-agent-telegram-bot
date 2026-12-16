import { InlineKeyboard } from "grammy";
import type { JobEntryDto } from "@job-search-bot/application";

const TELEGRAM_MAX_MESSAGE_LENGTH = 4096;
const MARKDOWN_V2_ESCAPE_PATTERN = /[_*[\]()~`>#+\-=|{}.!]/g;

export function escapeMarkdownV2(text: string): string {
  return text.replace(MARKDOWN_V2_ESCAPE_PATTERN, "\\$&");
}

export interface FormattedJobMessage {
  readonly text: string;
  readonly parseMode: "MarkdownV2";
}

export interface FormatResultsOptions {
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly query?: string;
}

export interface JobSearchFormattedResult {
  readonly text: string;
  readonly parseMode: "MarkdownV2";
  readonly page: number;
  readonly totalPages: number;
}

function formatJobEntry(job: JobEntryDto, index: number): string {
  const lines: string[] = [];

  const meta: string[] = [];
  if (job.location) meta.push(`📍 ${escapeMarkdownV2(job.location)}`);
  if (job.salary) meta.push(`💰 ${escapeMarkdownV2(job.salary)}`);
  if (job.employmentType) meta.push(escapeMarkdownV2(job.employmentType));

  const match = job.score !== undefined
    ? `⭐ ${Math.round(job.score * 100)}% ${"█".repeat(Math.round(job.score * 10))}${"░".repeat(Math.round((1 - job.score) * 10))}`
    : "";

  const apply = job.applyUrl ?? job.url;
  const applyPart = apply ? ` · [Apply](${apply})` : "";

  lines.push(`${index + 1}\\. *${escapeMarkdownV2(job.title)}* — _${escapeMarkdownV2(job.company)}_`);
  if (meta.length > 0) lines.push(meta.join(" · "));
  if (job.matchedSkills?.length) lines.push(`🟢 Skills: ${escapeMarkdownV2(job.matchedSkills.join(", "))}`);
  if (job.missingSkills?.length) lines.push(`🧩 Skill gaps: ${escapeMarkdownV2(job.missingSkills.join(", "))}`);
  if (job.visaSponsorshipStatus === "available") lines.push("🛂 Sponsorship: source-confirmed");
  else if (job.visaSponsorshipStatus === "not_available") lines.push("🛂 Sponsorship: not available");
  else if (job.visaSponsorshipStatus === "unknown") lines.push("🛂 Sponsorship: unverified");
  if (job.rankingFactors) {
    const f = job.rankingFactors;
    lines.push(`📊 Fit: skills ${Math.round(f.skillsMatch * 100)}% · experience ${Math.round(f.experienceMatch * 100)}% · location ${Math.round(f.locationFit * 100)}% · salary ${Math.round(f.salaryFit * 100)}%`);
  }
  if (match) lines.push(match + applyPart);
  else if (applyPart) lines.push(applyPart.trim().replace(/^·\s*/, ""));

  return lines.join("\n");
}

export function formatJobSearchResults(
  jobs: readonly JobEntryDto[],
  opts: FormatResultsOptions,
): JobSearchFormattedResult {
  // Pagination is driven by the jobs actually returned for this search, not the
  // raw DB total (which counts all rows in the table, not this result set).
  const totalPages = Math.max(1, Math.ceil(jobs.length / opts.pageSize));
  const safePage = Math.min(Math.max(opts.page, 0), totalPages - 1);
  const start = safePage * opts.pageSize;
  const pageJobs = jobs.slice(start, start + opts.pageSize);

  if (pageJobs.length === 0) {
    return {
      text: "*No jobs found\\. Try broadening your search\\.*",
      parseMode: "MarkdownV2",
      page: safePage,
      totalPages,
    };
  }

  const count = jobs.length;
  const header = opts.query
    ? `*🔍 ${escapeMarkdownV2(opts.query)}* — showing ${start + 1}\\–${start + pageJobs.length} of ${count}\n\n`
    : `*🔍 Job Search Results* — ${start + 1}\\–${start + pageJobs.length} of ${count}\n\n`;

  let text = header + pageJobs.map((j, i) => formatJobEntry(j, start + i)).join("\n\n");

  if (totalPages > 1) {
    text += `\n\n_Page ${safePage + 1}/${totalPages}_`;
  }

  if (text.length > TELEGRAM_MAX_MESSAGE_LENGTH) {
    text = text.slice(0, TELEGRAM_MAX_MESSAGE_LENGTH - 1);
  }

  return { text, parseMode: "MarkdownV2", page: safePage, totalPages };
}

/** Build a Prev/Next keyboard for paginated results. Returns undefined when a single page. */
export function buildResultsKeyboard(page: number, totalPages: number): InlineKeyboard | undefined {
  if (totalPages <= 1) return undefined;

  const keyboard = new InlineKeyboard();
  if (page > 0) keyboard.text("‹ Prev", `pg:prev:${page}`);
  if (page < totalPages - 1) keyboard.text("Next ›", `pg:next:${page}`);
  return keyboard;
}

export function formatProfileResponse(
  profile: {
    skills: readonly string[];
    experience?: string;
    preferredSalary?: string;
    preferredLocation?: string;
    preferredRemote: boolean;
    visaSponsorship?: boolean;
    notificationEnabled: boolean;
    searchInterval: string;
  },
): FormattedJobMessage {
  const lines: string[] = ["*👤 Your Profile*\n"];

  lines.push(`*Skills:* ${profile.skills.length > 0 ? escapeMarkdownV2(profile.skills.join(", ")) : "\\(not set\\)"}`);
  if (profile.experience) lines.push(`*Experience:* ${escapeMarkdownV2(profile.experience)}`);
  if (profile.preferredSalary) lines.push(`*Salary:* ${escapeMarkdownV2(profile.preferredSalary)}`);
  if (profile.preferredLocation) lines.push(`*Location:* ${escapeMarkdownV2(profile.preferredLocation)}`);
  lines.push(`*Remote:* ${profile.preferredRemote ? "✅ Yes" : "❌ No"}`);
  if (profile.visaSponsorship !== undefined) lines.push(`*Visa sponsorship needed:* ${profile.visaSponsorship ? "✅ Yes" : "❌ No"}`);
  lines.push(`*Notifications:* ${profile.notificationEnabled ? "✅ " + escapeMarkdownV2(profile.searchInterval) : "❌ Off"}`);

  lines.push("", "Use /subscribe or /unsubscribe to manage alerts\\.");
  return { text: lines.join("\n"), parseMode: "MarkdownV2" };
}

export function formatStatusResponse(status: {
  uptime: string;
  searchesToday: number;
  searchesTotal: number;
  savedCount: number;
}): FormattedJobMessage {
  return {
    text: [
      "*📊 Bot Status*",
      "",
      `*Uptime:* ${escapeMarkdownV2(status.uptime)}`,
      `*Searches today:* ${status.searchesToday}`,
      `*Total searches:* ${status.searchesTotal}`,
      `*Saved searches:* ${status.savedCount}`,
      "",
      "All systems operational ✅",
    ].join("\n"),
    parseMode: "MarkdownV2",
  };
}

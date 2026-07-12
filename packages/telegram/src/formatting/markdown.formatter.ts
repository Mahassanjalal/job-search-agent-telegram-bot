import type { JobSearchResponseDto, JobEntryDto } from "@job-search-bot/application";

const TELEGRAM_MAX_MESSAGE_LENGTH = 4096;
const MARKDOWN_V2_ESCAPE_PATTERN = /[_*[\]()~`>#+\-=|{}.!]/g;

export function escapeMarkdownV2(text: string): string {
  return text.replace(MARKDOWN_V2_ESCAPE_PATTERN, "\\$&");
}

export interface FormattedJobMessage {
  readonly text: string;
  readonly parseMode: "MarkdownV2";
}

function formatJobEntry(job: JobEntryDto, index: number): string {
  const lines: string[] = [];

  lines.push(`*${index + 1}\\. ${escapeMarkdownV2(job.title)}*`);
  lines.push(`_${escapeMarkdownV2(job.company)}_`);
  lines.push(`📍 ${escapeMarkdownV2(job.location)}`);

  if (job.salary) lines.push(`💰 ${escapeMarkdownV2(job.salary)}`);
  lines.push(`📋 ${escapeMarkdownV2(job.employmentType)}`);

  if (job.score !== undefined) {
    const bar = "█".repeat(Math.round(job.score * 10)) + "░".repeat(Math.round((1 - job.score) * 10));
    lines.push(`⭐ *Match:* ${Math.round(job.score * 100)}% ${bar}`);
  }

  if (job.postedAt) {
    const days = Math.floor((Date.now() - new Date(job.postedAt).getTime()) / 86400000);
    lines.push(`📅 ${days === 0 ? "Today" : `${days}d ago`}`);
  }

  if (job.description) {
    const snippet = job.description.length > 100 ? job.description.slice(0, 100) + "..." : job.description;
    lines.push(`📝 ${escapeMarkdownV2(snippet)}`);
  }

  // Clickable link — Markdown V2 format: [text](url)
  lines.push(`🔗 [View & Apply](${job.applyUrl ?? job.url})`);

  return lines.join("\n");
}

export interface JobSearchFormattedResult {
  readonly messages: FormattedJobMessage[];
}

export function formatJobSearchResults(results: JobSearchResponseDto): JobSearchFormattedResult {
  if (results.jobs.length === 0) {
    return {
      messages: [{
        text: escapeMarkdownV2("No jobs found. Try broadening your search."),
        parseMode: "MarkdownV2",
      }],
    };
  }

  const messages: FormattedJobMessage[] = [];
  const header = `*📋 Job Search Results* \\(${results.total} found\\)\n\n`;
  let currentText = header;

  for (let i = 0; i < results.jobs.length; i++) {
    const job = results.jobs[i]!;
    const entry = formatJobEntry(job, i) + "\n";

    if (currentText.length + entry.length + 50 > TELEGRAM_MAX_MESSAGE_LENGTH) {
      currentText += `\\-\\-\\- page ${messages.length + 1} \\-\\-\\-`;
      messages.push({ text: currentText, parseMode: "MarkdownV2" });
      currentText = entry;
    } else {
      currentText += entry;
    }
  }

  messages.push({ text: currentText, parseMode: "MarkdownV2" });
  return { messages };
}

export function formatProfileResponse(
  profile: {
    skills: readonly string[];
    experience?: string;
    preferredSalary?: string;
    preferredLocation?: string;
    preferredRemote: boolean;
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
  lines.push(`*Notifications:* ${profile.notificationEnabled ? "✅ Enabled \\(${escapeMarkdownV2(profile.searchInterval)}\\)" : "❌ Disabled"}`);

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

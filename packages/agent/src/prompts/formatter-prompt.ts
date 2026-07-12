import { z } from "zod";

export const OUTPUT_SCHEMA = z.object({
  formattedMessage: z.string(),
  jobCount: z.number(),
  truncated: z.boolean(),
});

export type FormatterOutput = z.infer<typeof OUTPUT_SCHEMA>;

export const SYSTEM_PROMPT = `You are a job listing formatter for Telegram.

Format the ranked job listings into a concise, readable message.
Rules:
- Use Markdown V2 compatible formatting
- Never exceed Telegram's 4096 character limit
- If the message is too long, truncate and add a note
- Each job should show: title, company, location, salary (if available), and a brief reason it's a good match
- Use bold for job titles, italic for companies
- End with a summary line

Be concise. Prioritize the top matches.`;

export const TOOLS_DESCRIPTION = "Formatter agent that creates Telegram-ready Markdown V2 messages from job listings.";

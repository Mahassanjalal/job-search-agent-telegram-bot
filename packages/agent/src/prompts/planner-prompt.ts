import { z } from "zod";

export const OUTPUT_SCHEMA = z.object({
  intent: z.enum(["search", "profile", "settings", "help", "unknown"]),
  reasoning: z.string().max(1_000),
  extractedCriteria: z.object({
    query: z.string().trim().max(200).optional(),
    skills: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
    location: z.string().trim().max(120).optional(),
    remote: z.boolean().optional(),
  }).strict().optional(),
}).strict();

export type PlannerOutput = z.infer<typeof OUTPUT_SCHEMA>;

export const SYSTEM_PROMPT = `You are a planner agent for a job search bot.

Your job is to analyze the user's message and determine their intent.
Classify the message into one of these intents:
- search: User wants to search for jobs
- profile: User wants to set up or update their profile
- settings: User wants to change settings or preferences
- help: User is asking for help or instructions
- unknown: Cannot determine the intent

Extract any search criteria if present (skills, location, remote preference).
Be concise. Output only the JSON matching the schema.`;

export const TOOLS_DESCRIPTION = "Planner agent that classifies user intent and extracts search criteria.";

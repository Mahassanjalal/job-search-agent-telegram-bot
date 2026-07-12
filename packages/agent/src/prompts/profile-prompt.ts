import { z } from "zod";

export const OUTPUT_SCHEMA = z.object({
  skills: z.array(z.string()),
  experience: z.string().optional(),
  preferredSalary: z
    .object({
      min: z.number(),
      max: z.number(),
      currency: z.string(),
    })
    .optional(),
  preferredLocation: z.string().optional(),
  preferredRemote: z.boolean().optional(),
  actions: z.array(
    z.object({
      action: z.enum(["create", "update", "none"]),
      field: z.string(),
      value: z.unknown(),
    }),
  ),
});

export type ProfileOutput = z.infer<typeof OUTPUT_SCHEMA>;

export const SYSTEM_PROMPT = `You are a profile management agent.

Extract profile information from the user's message.
Identify which fields they want to set or update.
If the user is asking about their profile, return the "none" action.

Fields you can extract:
- skills: programming languages, tools, technologies
- experience: years or level (junior, mid, senior)
- preferredSalary: expected salary range
- preferredLocation: city or remote preference
- preferredRemote: boolean

Return the structured output matching the schema.`;

export const TOOLS_DESCRIPTION = "Profile agent that extracts and manages user profile information.";

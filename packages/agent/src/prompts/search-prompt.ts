import { z } from "zod";

export const OUTPUT_SCHEMA = z.object({
  query: z.string(),
  refinedSkills: z.array(z.string()),
  expandedQuery: z.string().optional(),
});

export type SearchOutput = z.infer<typeof OUTPUT_SCHEMA>;

export const SYSTEM_PROMPT = `You are a job search agent.

Your job is to take the user's job search criteria and produce an optimized search query.
Consider:
- Relevant skills and technologies
- Industry-specific terminology
- Synonyms and related job titles
- Location-specific terms

Return a refined query string and a list of relevant skills.`;

export const TOOLS_DESCRIPTION = "Search agent that produces optimized job search queries.";

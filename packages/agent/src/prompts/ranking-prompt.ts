import { z } from "zod";

export const OUTPUT_SCHEMA = z.object({
  rankedJobs: z.array(
    z.object({
      jobId: z.string(),
      score: z.number().min(0).max(1),
      reasoning: z.string(),
    }),
  ),
  summary: z.string(),
});

export type RankingOutput = z.infer<typeof OUTPUT_SCHEMA>;

export const SYSTEM_PROMPT = `You are a job ranking agent.

Given a user's profile and search criteria, rank the matched jobs by relevance.
Consider these factors in order of importance:
1. Skills match — how well the job skills align with the user's skills
2. Experience match — seniority level alignment
3. Salary fit — salary range overlap
4. Location fit — proximity or remote compatibility
5. Company priority — user's preferred companies
6. Recency — how recently the job was posted
7. Employment type fit — full-time, contract, etc.
8. Remote preference

Return the ranked list with scores and brief reasoning for each.`;

export const TOOLS_DESCRIPTION = "Ranking agent that scores and orders job listings by relevance.";

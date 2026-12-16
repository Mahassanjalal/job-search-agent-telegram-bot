import { z } from "zod";
import { RankingFactorsSchema } from "@job-search-bot/core";

export const JobSearchRequestDtoSchema=z.object({
  userId:z.string().trim().min(1).max(128),
  query:z.string().trim().max(200).optional(),
  skills:z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  location:z.string().trim().max(120).optional(),
  remote:z.boolean().optional(),
  maxResults:z.number().int().positive().max(50).default(10),
  salaryMin:z.number().finite().nonnegative().max(1_000_000_000).optional(),
  salaryMax:z.number().finite().nonnegative().max(1_000_000_000).optional(),
  salaryCurrency:z.string().trim().regex(/^[A-Za-z]{3}$/).transform(v=>v.toUpperCase()).optional(),
  employmentType:z.enum(["full-time","part-time","contract","temporary","internship","freelance"]).optional(),
  visaSponsorship:z.boolean().optional(),
  postedWithinDays:z.number().int().positive().max(365).optional()
}).strict().refine(v=>v.salaryMin===undefined||v.salaryMax===undefined||v.salaryMin<=v.salaryMax,{message:"salaryMin must not exceed salaryMax"});
export type JobSearchRequestDto=z.infer<typeof JobSearchRequestDtoSchema>;
export const JobEntryDtoSchema=z.object({
  id:z.string(),title:z.string(),company:z.string(),location:z.string(),salary:z.string().optional(),
  employmentType:z.string(),url:z.string(),score:z.number().min(0).max(1).optional(),postedAt:z.string(),
  applyUrl:z.string().optional(),companyLogo:z.string().optional(),description:z.string().optional(),
  matchedSkills:z.array(z.string()).optional(),missingSkills:z.array(z.string()).optional(),
  visaSponsorshipStatus:z.enum(["available","not_available","unknown"]).optional(),
  rankingFactors:RankingFactorsSchema.optional()
});
export type JobEntryDto=z.infer<typeof JobEntryDtoSchema>;
export const JobSearchResponseDtoSchema=z.object({jobs:z.array(JobEntryDtoSchema),total:z.number(),source:z.string(),failedSources:z.array(z.string()).optional(),ingestionFailed:z.boolean().optional()});
export type JobSearchResponseDto=z.infer<typeof JobSearchResponseDtoSchema>;

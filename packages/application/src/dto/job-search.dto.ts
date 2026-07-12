import { z } from "zod";

export const JobSearchRequestDtoSchema = z.object({
  userId: z.string().min(1),
  query: z.string().optional(),
  skills: z.array(z.string()).optional(),
  location: z.string().optional(),
  remote: z.boolean().optional(),
  maxResults: z.number().int().positive().default(10),
});

export type JobSearchRequestDto = z.infer<typeof JobSearchRequestDtoSchema>;

export const JobEntryDtoSchema = z.object({
  id: z.string(),
  title: z.string(),
  company: z.string(),
  location: z.string(),
  salary: z.string().optional(),
  employmentType: z.string(),
  url: z.string(),
  score: z.number().min(0).max(1).optional(),
  postedAt: z.string(),
  applyUrl: z.string().optional(),
  companyLogo: z.string().optional(),
  description: z.string().optional(),
});

export type JobEntryDto = z.infer<typeof JobEntryDtoSchema>;

export const JobSearchResponseDtoSchema = z.object({
  jobs: z.array(JobEntryDtoSchema),
  total: z.number(),
  source: z.string(),
});

export type JobSearchResponseDto = z.infer<typeof JobSearchResponseDtoSchema>;

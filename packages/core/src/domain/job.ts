import { z } from "zod";
import { SalaryRangeSchema } from "./salary-range.js";
import { LocationSchema } from "./location.js";

export const EmploymentTypeSchema = z.enum([
  "full-time",
  "part-time",
  "contract",
  "temporary",
  "internship",
  "freelance",
]);

export type EmploymentType = z.infer<typeof EmploymentTypeSchema>;

export const JobSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  company: z.string().min(1),
  description: z.string().min(1),
  url: z.string().url(),
  location: LocationSchema,
  salary: SalaryRangeSchema.optional(),
  employmentType: EmploymentTypeSchema.default("full-time"),
  skills: z.array(z.string()).default([]),
  experience: z.string().optional(),
  postedAt: z.string().datetime(),
  source: z.string().min(1),
  companyPriority: z.number().int().nonnegative().default(0),
  visaSponsorship: z.boolean().default(false),
  language: z.string().default("en"),
  remote: z.boolean().default(false),
});

export type Job = z.infer<typeof JobSchema>;

export function createJob(data: Omit<Job, "remote"> & { remote?: boolean }): Job {
  return JobSchema.parse(data);
}

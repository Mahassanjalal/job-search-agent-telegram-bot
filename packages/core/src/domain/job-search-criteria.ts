import { z } from "zod";
import { SalaryRangeSchema } from "./salary-range.js";
import { LocationSchema } from "./location.js";
import { EmploymentTypeSchema } from "./job.js";

export const JobSearchCriteriaSchema = z.object({
  query: z.string().optional(),
  skills: z.array(z.string()).default([]),
  location: LocationSchema.optional(),
  salary: SalaryRangeSchema.optional(),
  employmentType: EmploymentTypeSchema.optional(),
  remote: z.boolean().optional(),
  maxDistance: z.number().nonnegative().optional(),
  postedWithinDays: z.number().int().nonnegative().optional(),
  visaSponsorship: z.boolean().optional(),
  companyPriorityFilter: z.number().int().nonnegative().optional(),
  language: z.string().optional(),
  page: z.number().int().nonnegative().default(0),
  limit: z.number().int().positive().default(20),
});

export type JobSearchCriteria = z.infer<typeof JobSearchCriteriaSchema>;

export function createJobSearchCriteria(
  data: Partial<JobSearchCriteria>,
): JobSearchCriteria {
  return JobSearchCriteriaSchema.parse(data);
}

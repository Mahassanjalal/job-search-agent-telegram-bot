import { z } from "zod";
import { SalaryRangeSchema } from "./salary-range.js";
import { LocationSchema } from "./location.js";
import { EmploymentTypeSchema } from "./job.js";

export const UserProfileSchema = z.object({
  userId: z.string().min(1),
  telegramChatId: z.string().min(1),
  skills: z.array(z.string()).default([]),
  experience: z.string().optional(),
  preferredSalary: SalaryRangeSchema.optional(),
  preferredLocation: LocationSchema.optional(),
  preferredEmploymentType: EmploymentTypeSchema.optional(),
  preferredRemote: z.boolean().default(false),
  maxSearchDistance: z.number().nonnegative().default(50),
  visaSponsorship: z.boolean().default(false),
  language: z.string().default("en"),
  companyPriorities: z.array(z.string()).default([]),
  notificationEnabled: z.boolean().default(false),
  searchInterval: z.enum(["daily", "weekly", "manual"]).default("manual"),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type UserProfile = z.infer<typeof UserProfileSchema>;

export function createUserProfile(
  data: Omit<UserProfile, "createdAt" | "updatedAt"> & {
    createdAt?: string;
    updatedAt?: string;
  },
): UserProfile {
  const now = new Date().toISOString();
  return UserProfileSchema.parse({
    ...data,
    createdAt: data.createdAt ?? now,
    updatedAt: data.updatedAt ?? now,
  });
}

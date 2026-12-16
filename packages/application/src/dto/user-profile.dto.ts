import { z } from "zod";

const SkillSchema = z.string().trim().min(1).max(80);
const CurrencySchema = z.string().trim().regex(/^[A-Za-z]{3}$/).transform((value) => value.toUpperCase());
const CountrySchema = z.string().trim().regex(/^[A-Za-z]{2}$/).transform((value) => value.toUpperCase());

export const UpdateProfileRequestDtoSchema = z.object({
  userId: z.string().trim().min(1).max(128),
  skills: z.array(SkillSchema).max(100).optional()
    .transform((skills) => skills === undefined ? undefined : [...new Set(skills.map((s) => s.toLowerCase()))]),
  experience: z.string().trim().max(120).nullable().optional(),
  preferredSalaryMin: z.number().finite().nonnegative().nullable().optional(),
  preferredSalaryMax: z.number().finite().nonnegative().nullable().optional(),
  preferredSalaryCurrency: CurrencySchema.optional(),
  clearPreferredSalary: z.boolean().optional(),
  preferredLocation: z.string().trim().min(1).max(120).nullable().optional(),
  preferredLocationCountry: CountrySchema.nullable().optional(),
  preferredRemote: z.boolean().optional(),
  visaSponsorship: z.boolean().optional(),
  notificationEnabled: z.boolean().optional(),
  searchInterval: z.enum(["daily", "weekly", "manual"]).optional(),
}).strict().superRefine((value, ctx) => {
  if (
    value.preferredSalaryMin !== undefined &&
    value.preferredSalaryMin !== null &&
    value.preferredSalaryMax !== undefined &&
    value.preferredSalaryMax !== null &&
    value.preferredSalaryMin > value.preferredSalaryMax
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["preferredSalaryMin"],
      message: "Minimum salary cannot exceed maximum salary.",
    });
  }
  if (value.clearPreferredSalary && (
    value.preferredSalaryMin !== undefined ||
    value.preferredSalaryMax !== undefined ||
    value.preferredSalaryCurrency !== undefined
  )) {
    ctx.addIssue({
      code: "custom",
      path: ["clearPreferredSalary"],
      message: "Do not combine clearPreferredSalary with salary values.",
    });
  }
});

export type UpdateProfileRequestDto = z.infer<typeof UpdateProfileRequestDtoSchema>;

export const ProfileResponseDtoSchema = z.object({
  userId: z.string(),
  skills: z.array(z.string()),
  experience: z.string().optional(),
  preferredSalary: z.string().optional(),
  preferredLocation: z.string().optional(),
  preferredRemote: z.boolean(),
  visaSponsorship: z.boolean(),
  notificationEnabled: z.boolean(),
  searchInterval: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ProfileResponseDto = z.infer<typeof ProfileResponseDtoSchema>;

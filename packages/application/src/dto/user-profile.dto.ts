import { z } from "zod";

export const UpdateProfileRequestDtoSchema = z.object({
  userId: z.string().min(1),
  skills: z.array(z.string()).optional(),
  experience: z.string().optional(),
  preferredSalaryMin: z.number().nonnegative().optional(),
  preferredSalaryMax: z.number().nonnegative().optional(),
  preferredLocation: z.string().optional(),
  preferredRemote: z.boolean().optional(),
  notificationEnabled: z.boolean().optional(),
  searchInterval: z.enum(["daily", "weekly", "manual"]).optional(),
});

export type UpdateProfileRequestDto = z.infer<typeof UpdateProfileRequestDtoSchema>;

export const ProfileResponseDtoSchema = z.object({
  userId: z.string(),
  skills: z.array(z.string()),
  experience: z.string().optional(),
  preferredSalary: z.string().optional(),
  preferredLocation: z.string().optional(),
  preferredRemote: z.boolean(),
  notificationEnabled: z.boolean(),
  searchInterval: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type ProfileResponseDto = z.infer<typeof ProfileResponseDtoSchema>;

import { z } from "zod";

export const SalaryRangeSchema = z
  .object({
    min: z.number().nonnegative(),
    max: z.number().nonnegative(),
    currency: z.string().length(3).default("USD"),
  })
  .refine((data) => data.min <= data.max, {
    message: "min salary must be <= max salary",
  });

export type SalaryRange = z.infer<typeof SalaryRangeSchema>;

export function createSalaryRange(
  min: number,
  max: number,
  currency = "USD",
): SalaryRange {
  return SalaryRangeSchema.parse({ min, max, currency });
}

import { z } from "zod";

function generateId(): string {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export const UsageMetricSchema = z.object({
  id: z.string().min(1),
  userId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  searches: z.number().int().nonnegative().default(0),
  createdAt: z.string().datetime(),
});

export type UsageMetric = z.infer<typeof UsageMetricSchema>;

export function createUsageMetric(
  data: Omit<UsageMetric, "id" | "createdAt"> & { id?: string; createdAt?: string },
): UsageMetric {
  return UsageMetricSchema.parse({
    ...data,
    id: data.id ?? generateId(),
    createdAt: data.createdAt ?? new Date().toISOString(),
  });
}

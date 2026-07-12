import { z } from "zod";

function generateId(): string {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export const SavedSearchSchema = z.object({
  id: z.string().min(1),
  userId: z.string().min(1),
  name: z.string().min(1).max(100),
  query: z.string().optional(),
  skills: z.array(z.string()).default([]),
  location: z.string().optional(),
  remote: z.boolean().optional(),
  chatId: z.string().optional(),
  createdAt: z.string().datetime(),
});

export type SavedSearch = z.infer<typeof SavedSearchSchema>;

export function createSavedSearch(
  data: Omit<SavedSearch, "id" | "createdAt"> & { id?: string; createdAt?: string },
): SavedSearch {
  return SavedSearchSchema.parse({
    ...data,
    id: data.id ?? generateId(),
    createdAt: data.createdAt ?? new Date().toISOString(),
  });
}

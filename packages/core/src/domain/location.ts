import { z } from "zod";

export const LocationSchema = z.object({
  city: z.string().min(1),
  state: z.string().optional(),
  country: z.string().length(2),
  remote: z.boolean().default(false),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
});

export type Location = z.infer<typeof LocationSchema>;

export function createLocation(data: Omit<Location, "remote"> & { remote?: boolean }): Location {
  return LocationSchema.parse(data);
}

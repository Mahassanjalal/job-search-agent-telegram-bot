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

/**
 * Maps a free-text location (e.g. "Riyadh", "Dubai", "Saudi Arabia", "New York")
 * to a normalized { city, country } pair. City-aware for GCC and common regions so
 * job sources (SerpAPI, Indeed, LinkedIn) receive a valid country code instead of a
 * hardwired default. Returns undefined when the text carries no recognizable location.
 */
const COUNTRY_KEYWORDS: ReadonlyArray<{ keywords: string[]; country: string; city?: string }> = [
  { keywords: ["Saudi", "Riyadh", "Jeddah", "Dammam", "Khobar", "Mecca", "Medina"], country: "SA" },
  { keywords: ["UAE", "Emirates", "Dubai", "Abu Dhabi", "Sharjah", "Ajman", "Al Ain"], country: "AE" },
  { keywords: ["Qatar", "Doha"], country: "QA" },
  { keywords: ["Kuwait", "Kuwait City"], country: "KW" },
  { keywords: ["Oman", "Muscat"], country: "OM" },
  { keywords: ["Bahrain", "Manama"], country: "BH" },
  { keywords: ["Egypt", "Cairo", "Alexandria", "Giza"], country: "EG" },
  { keywords: ["Jordan", "Amman"], country: "JO" },
  { keywords: ["Lebanon", "Beirut"], country: "LB" },
  { keywords: ["Iraq", "Baghdad", "Basra"], country: "IQ" },
  { keywords: ["USA", "United States", "America", "New York", "California", "Texas", "Seattle", "San Francisco", "Chicago", "Boston"], country: "US" },
  { keywords: ["UK", "United Kingdom", "England", "London", "Manchester"], country: "GB" },
  { keywords: ["Canada", "Toronto", "Vancouver", "Montreal"], country: "CA" },
  { keywords: ["Germany", "Berlin", "Munich", "Frankfurt"], country: "DE" },
  { keywords: ["France", "Paris"], country: "FR" },
  { keywords: ["India", "Bangalore", "Mumbai", "Delhi", "Hyderabad", "Pune"], country: "IN" },
  { keywords: ["Pakistan", "Karachi", "Lahore", "Islamabad"], country: "PK" },
  { keywords: ["Singapore"], country: "SG" },
  { keywords: ["Australia", "Sydney", "Melbourne"], country: "AU" },
  { keywords: ["Remote"], country: "US" },
];

export function resolveLocation(text: string | undefined): { city: string; country: string } | undefined {
  if (!text) return undefined;
  const original = text.trim();
  const lower = original.toLowerCase();
  if (!lower) return undefined;

  for (const entry of COUNTRY_KEYWORDS) {
    // Prefer the longest matching keyword (e.g. "saudi arabia" over "saudi") so
    // multi-word regions win and produce a correctly-cased city label.
    let bestKeyword: string | undefined;
    for (const keyword of entry.keywords) {
      const kwLower = keyword.toLowerCase();
      const matched = kwLower.includes(" ")
        ? lower.includes(kwLower)
        : new RegExp(`\\b${kwLower}\\b`, "i").test(lower);
      if (matched && (!bestKeyword || keyword.length > bestKeyword.length)) {
        bestKeyword = keyword;
      }
    }
    if (bestKeyword) {
      return { city: bestKeyword, country: entry.country };
    }
  }
  return undefined;
}

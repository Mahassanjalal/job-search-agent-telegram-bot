import { ok, fail, HttpError, createJob, createStableJobId, extractJobSkills, classifyVisaSponsorship, inferSeniority } from "@job-search-bot/core";
import type { IJobSource, JobSourceResult, JobSearchCriteria, IHttpClient, ILogger, Result } from "@job-search-bot/core";

export interface RemoteOkSourceDependencies {
  readonly httpClient: IHttpClient;
  readonly logger: ILogger;
}

export class RemoteOkSource implements IJobSource {
  public readonly name = "remoteok";
  private readonly deps: RemoteOkSourceDependencies;

  constructor(deps: RemoteOkSourceDependencies) {
    this.deps = deps;
  }

  public async search(criteria: JobSearchCriteria): Promise<Result<JobSourceResult, HttpError>> {
    const query = criteria.query ?? criteria.skills.join(" ");
    this.deps.logger.info({ query, remote: criteria.remote }, "RemoteOkSource.search");

    const params = new URLSearchParams();
    if (query) params.set("tag", query);

    const url = `https://remoteok.com/api${query ? `?${params.toString()}` : ""}`;
    const result = await this.deps.httpClient.get<RemoteOkResponse>(url);

    if (result.ok) {
      const body = result.value;
      const jobs = this.filterJobItems(body)
        .map((item) => this.mapToJob(item, criteria))
        .filter((job): job is NonNullable<typeof job> => job !== null);
      return ok({ jobs, source: this.name });
    }
    return fail(result.error);
  }

  private filterJobItems(body: RemoteOkResponse): RemoteOkJobItem[] {
    if (!Array.isArray(body)) return [];
    return body.filter((item): item is RemoteOkJobItem => item && typeof item.id === "string");
  }

  private mapToJob(item: RemoteOkJobItem, criteria: JobSearchCriteria) {
    if (!item.position || !item.company) return null;

    const title = item.position.trim();
    const company = item.company.trim();
    const description = (item.description ?? "").trim();
    const url = item.apply_url || item.url || `https://remoteok.com/remote-jobs/${item.id}`;
    const postedAt = item.date && Number(item.date) > 0 ? new Date(Number(item.date) * 1000).toISOString() : new Date(0).toISOString();

    const locationCity = item.location ? item.location.trim() : "Remote";
    const country = this.inferCountry(item.location) ?? criteria.location?.country ?? "ZZ";

    return createJob({
      id: createStableJobId({ source: this.name, title, company, postedAt, url }),
      title,
      company,
      description: description || `${title} at ${company}`,
      url,
      location: { city: locationCity, country, remote: true },
      salary: this.parseSalary(item.salary),
      employmentType: this.inferEmploymentType(item.tags),
      skills: extractJobSkills(description, item.tags ?? []),
      experience: inferSeniority(title, description),
      postedAt,
      source: this.name,
      companyPriority: 0,
      visaSponsorship: false,
      visaSponsorshipStatus: classifyVisaSponsorship(description),
      language: "en",
      remote: true,
    });
  }

  private parseSalary(salary?: string) {
    if (!salary) return undefined;
    const match = salary.match(/(?:USD?|\$)?\s*(\d{1,3}(?:,\d{3})+|\d+)(k|m)?(?:\s*-\s*(?:USD?|\$)?\s*(\d{1,3}(?:,\d{3})+|\d+)(k|m)?)?/i);
    if (!match) return undefined;
    const minStr = match[1];
    const minMultiplier = match[2]?.toLowerCase();
    const maxStr = match[3];
    const maxMultiplier = match[4]?.toLowerCase();
    if (!minStr) return undefined;

    const parseAmount = (value: string, multiplier?: string): number => {
      const base = Number.parseInt(value.replace(/,/g, ""), 10);
      if (multiplier === "k") return base * 1000;
      if (multiplier === "m") return base * 1_000_000;
      return base;
    };

    const min = parseAmount(minStr, minMultiplier);
    const max = maxStr ? parseAmount(maxStr, maxMultiplier) : min;
    if (Number.isNaN(min) || min <= 0) return undefined;
    return { min, max: max >= min ? max : min, currency: "USD" };
  }

  private inferEmploymentType(tags?: string[]): "full-time" | "part-time" | "contract" | "freelance" | "internship" {
    const type = tags?.join(" ").toLowerCase() ?? "";
    if (type.includes("part-time") || type.includes("part time")) return "part-time";
    if (type.includes("contract")) return "contract";
    if (type.includes("freelance")) return "freelance";
    if (type.includes("internship")) return "internship";
    return "full-time";
  }


  private inferCountry(location?: string): string | undefined {
    if (!location) return undefined;
    const text = location.toLowerCase();
    const map: Record<string, string> = {
      "united states": "US", "usa": "US", "us": "US", "america": "US",
      "canada": "CA", "united kingdom": "GB", "uk": "GB", "europe": "DE",
      "germany": "DE", "france": "FR", "netherlands": "NL", "spain": "ES",
      "australia": "AU", "india": "IN", "singapore": "SG", "japan": "JP",
      "dubai": "AE", "uae": "AE", "riyadh": "SA", "saudi": "SA", "qatar": "QA",
    };
    for (const [keyword, code] of Object.entries(map)) {
      if (text.includes(keyword)) return code;
    }
    return undefined;
  }
}

type RemoteOkResponse = RemoteOkItem[];

type RemoteOkItem = RemoteOkJobItem | RemoteOkMetaItem;

interface RemoteOkMetaItem {
  readonly legal?: string;
  readonly [key: string]: unknown;
}

interface RemoteOkJobItem {
  readonly id: string;
  readonly position: string;
  readonly company: string;
  readonly description?: string;
  readonly url?: string;
  readonly apply_url?: string;
  readonly location?: string;
  readonly salary?: string;
  readonly tags?: string[];
  readonly date?: string;
  readonly slug?: string;
}

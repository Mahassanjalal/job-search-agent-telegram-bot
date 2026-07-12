import { ok, fail, HttpError, createJob, createStableJobId } from "@job-search-bot/core";
import type { IJobSource, JobSourceResult, JobSearchCriteria, IHttpClient, ILogger, Result } from "@job-search-bot/core";

export interface SerpApiJobSourceDependencies {
  readonly httpClient: IHttpClient;
  readonly logger: ILogger;
  readonly apiKey: string;
}

/**
 * Fetches job listings from Google Jobs via SerpAPI.
 * Google Jobs aggregates LinkedIn, Indeed, Bayt.com, Glassdoor, and other
 * job boards — works well for GCC countries (UAE, SA, QA, KW, BH, OM).
 */
export class SerpApiJobSource implements IJobSource {
  public readonly name = "serpapi_google_jobs";
  private readonly deps: SerpApiJobSourceDependencies;

  // SerpAPI's `location` wants a real region name (e.g. "Saudi Arabia"), not an
  // ISO code — passing "SA" yields a 400 "Unsupported location".
  private static readonly COUNTRY_NAMES: Record<string, string> = {
    AE: "United Arab Emirates", SA: "Saudi Arabia", QA: "Qatar", KW: "Kuwait",
    OM: "Oman", BH: "Bahrain", EG: "Egypt", JO: "Jordan", LB: "Lebanon",
    IQ: "Iraq", US: "United States", GB: "United Kingdom", CA: "Canada",
    DE: "Germany", FR: "France", IN: "India", PK: "Pakistan", SG: "Singapore",
    AU: "Australia",
  };

  constructor(deps: SerpApiJobSourceDependencies) {
    this.deps = deps;
  }

  public async search(criteria: JobSearchCriteria): Promise<Result<JobSourceResult, HttpError>> {
    this.deps.logger.info(
      { query: criteria.query, skills: criteria.skills, location: criteria.location },
      "SerpApiJobSource.search",
    );

    const query = criteria.query ?? criteria.skills.join(" ");
    // SerpAPI's `location` expects a real region name (e.g. "Riyadh, Saudi Arabia"),
    // not an ISO code — passing "Riyadh, SA" returns 400 "Unsupported location".
    const location = criteria.location?.city
      ? `${criteria.location.city}, ${SerpApiJobSource.COUNTRY_NAMES[criteria.location.country] ?? criteria.location.country}`
      : undefined;

    const params = new URLSearchParams({
      engine: "google_jobs",
      q: query,
      api_key: this.deps.apiKey,
      hl: criteria.language ?? "en",
    });

    if (location) params.set("location", location);
    if (criteria.remote) params.set("q", `${query} remote`);

    const url = `https://serpapi.com/search?${params.toString()}`;

    const result = await this.deps.httpClient.get<SerpApiResponse>(url);

    if (result.ok) {
      const body = result.value;
      const jobs = (body.jobs_results ?? []).map((item) =>
        this.mapToJob(item, criteria),
      );
      return ok({ jobs, source: this.name });
    }

    return fail(result.error);
  }

  private mapToJob(
    item: SerpApiJobItem,
    criteria: JobSearchCriteria,
  ): ReturnType<typeof createJob> {
    const locationCity = item.location?.split(",")[0]?.trim() ?? "Unknown";
    const locationCountry = this.inferCountry(item.location, criteria.location?.country);

    const applyUrl = item.apply_options?.[0]?.link ?? item.share_link ?? "";
    const postedAt = item.detected_extensions?.posted_at
      ? this.parsePostedAt(item.detected_extensions.posted_at)
      : new Date().toISOString();

    return createJob({
      id: createStableJobId({ source: this.name, title: item.title, company: item.company_name, postedAt, url: applyUrl }),
      title: item.title,
      company: item.company_name,
      description: item.description ?? "",
      url: applyUrl,
      location: {
        city: locationCity,
        country: locationCountry,
        remote: item.detected_extensions?.work_from_home === true,
      },
      salary: item.detected_extensions?.salary
        ? this.parseSalary(item.detected_extensions.salary)
        : undefined,
      employmentType: (item.detected_extensions?.schedule_type?.toLowerCase() ?? "full-time") as
        | "full-time"
        | "part-time"
        | "contract"
        | "temporary"
        | "internship"
        | "freelance",
      skills: criteria.skills.length > 0 ? criteria.skills : [],
      experience: item.detected_extensions?.experience ?? undefined,
      postedAt,
      source: this.name,
      companyPriority: 0,
      visaSponsorship: false,
      language: criteria.language ?? "en",
      remote: item.detected_extensions?.work_from_home === true,
    });
  }

  private parseSalary(salaryStr: string): { min: number; max: number; currency: string } | undefined {
    const cleaned = salaryStr.replace(/[,]/g, "");
    const parts = cleaned.split(" - ");
    if (parts.length < 2) {
      const single = parseInt(parts[0]?.replace(/[^0-9]/g, "") ?? "", 10);
      if (isNaN(single)) return undefined;
      return { min: single, max: single, currency: "USD" };
    }
    const min = parseInt(parts[0]?.replace(/[^0-9]/g, "") ?? "", 10);
    const max = parseInt(parts[1]?.replace(/[^0-9]/g, "") ?? "", 10);
    if (isNaN(min) || isNaN(max)) return undefined;
    const currency = salaryStr.startsWith("AED")
      ? "AED"
      : salaryStr.startsWith("SAR")
        ? "SAR"
        : salaryStr.startsWith("QAR")
          ? "QAR"
          : "USD";
    return { min, max, currency };
  }

  private parsePostedAt(postedStr: string): string {
    const now = Date.now();
    const match = postedStr.match(/(\d+)\s*(hour|day|week|month|minute)s?\s+ago/i);
    if (!match) return new Date().toISOString();

    const num = parseInt(match[1]!, 10);
    const unit = match[2]!.toLowerCase();
    const ms =
      unit === "minute"
        ? num * 60 * 1000
        : unit === "hour"
          ? num * 60 * 60 * 1000
          : unit === "day"
            ? num * 24 * 60 * 60 * 1000
            : unit === "week"
              ? num * 7 * 24 * 60 * 60 * 1000
              : num * 30 * 24 * 60 * 60 * 1000;

    return new Date(now - ms).toISOString();
  }

  private inferCountry(
    locationStr: string | undefined,
    fallbackCountry: string | undefined,
  ): string {
    const gccCountries: Record<string, string> = {
      dubai: "AE",
      "united arab emirates": "AE",
      uae: "AE",
      abu: "AE",
      "abu dhabi": "AE",
      sharjah: "AE",
      riyadh: "SA",
      "saudi arabia": "SA",
      jeddah: "SA",
      "dammam": "SA",
      "khobar": "SA",
      doha: "QA",
      qatar: "QA",
      "kuwait": "KW",
      "kuwait city": "KW",
      muscat: "OM",
      oman: "OM",
      bahrain: "BH",
      manama: "BH",
    };

    if (!locationStr) return fallbackCountry ?? "AE";
    const lower = locationStr.toLowerCase();

    for (const [key, code] of Object.entries(gccCountries)) {
      if (lower.includes(key)) return code;
    }

    const countryMatch = locationStr.match(/\b([A-Z]{2})\b/);
    if (countryMatch) return countryMatch[1]!;

    return fallbackCountry ?? "AE";
  }
}

/* ─── SerpAPI Google Jobs response types ─── */

interface SerpApiResponse {
  jobs_results?: SerpApiJobItem[];
  error?: string;
}

interface SerpApiJobItem {
  title: string;
  company_name: string;
  location?: string;
  description?: string;
  share_link?: string;
  via?: string;
  job_id?: string;
  apply_options?: Array<{ title: string; link: string }>;
  related_links?: Array<{ link: string }>;
  detected_extensions?: {
    posted_at?: string;
    schedule_type?: string;
    salary?: string;
    work_from_home?: boolean;
    experience?: string;
  };
}

import { ok, fail, HttpError, createJob, createStableJobId, extractJobSkills, classifyVisaSponsorship } from "@job-search-bot/core";
import type { IJobSource, JobSourceResult, JobSearchCriteria, IHttpClient, ILogger, Result } from "@job-search-bot/core";

export interface JobicySourceDependencies {
  readonly httpClient: IHttpClient;
  readonly logger: ILogger;
}

export class JobicySource implements IJobSource {
  public readonly name = "jobicy";
  private readonly deps: JobicySourceDependencies;

  constructor(deps: JobicySourceDependencies) {
    this.deps = deps;
  }

  public async search(criteria: JobSearchCriteria): Promise<Result<JobSourceResult, HttpError>> {
    const query = criteria.query ?? criteria.skills.join(" ");
    this.deps.logger.info({ query }, "JobicySource.search");

    const params = new URLSearchParams({ count: "20" });
    if (query) params.set("tag", query);
    if (criteria.location?.country) {
      const geo = this.mapCountryToGeo(criteria.location.country);
      if (geo) params.set("geo", geo);
    }

    const url = `https://jobicy.com/api/v2/remote-jobs?${params.toString()}`;
    this.deps.logger.info({ url }, "JobicySource: REQUEST");
    const result = await this.deps.httpClient.get<JobicyResponse>(url);

    if (result.ok) {
      const body = result.value;
      if (!body.jobs?.length) {
        this.deps.logger.info({ url, jobs: 0 }, "JobicySource: RESPONSE (empty)");
        return ok({ jobs: [], source: this.name });
      }
      const jobs = body.jobs.map((item, i) => this.mapToJob(item, i, criteria));
      this.deps.logger.info({ url, jobs: jobs.length }, "JobicySource: RESPONSE (mapped jobs)");
      return ok({ jobs, source: this.name });
    }
    this.deps.logger.error({ url, statusCode: result.error.statusCode, error: result.error.message }, "JobicySource: REQUEST FAILED");
    return fail(result.error);
  }

  private mapToJob(item: JobicyJobItem, index: number, criteria: JobSearchCriteria) {
    const salary = item.annualSalaryMin
      ? { min: item.annualSalaryMin, max: item.annualSalaryMax ?? item.annualSalaryMin, currency: "USD" }
      : item.hourlySalaryMin
        ? { min: item.hourlySalaryMin, max: item.hourlySalaryMax ?? item.hourlySalaryMin, currency: "USD" }
        : undefined;

    const postedAt = item.pubDate && !Number.isNaN(new Date(item.pubDate).getTime()) ? new Date(item.pubDate).toISOString() : new Date(0).toISOString();
    const description = item.jobDescription ?? item.jobExcerpt ?? "";
    const url = item.url ?? `https://jobicy.com/jobs/${item.id ?? index}`;
    const type = item.jobType?.toLowerCase() ?? "";

    return createJob({
      id: createStableJobId({ source: this.name, title: item.jobTitle, company: item.companyName, postedAt, url }),
      title: item.jobTitle,
      company: item.companyName,
      description: description.trim() || `${item.jobTitle} at ${item.companyName}`,
      url,
      location: { city: item.jobCity ?? "Remote", country: criteria.location?.country ?? "ZZ", remote: true },
      salary,
      employmentType: type.includes("full") ? "full-time" : type.includes("part") ? "part-time" : type.includes("contract") ? "contract" : "full-time",
      skills: extractJobSkills(description, item.jobIndustry ?? []),
      experience: item.seniority?.toLowerCase() ?? undefined,
      postedAt,
      source: this.name,
      companyPriority: 0,
      visaSponsorship: false,
      visaSponsorshipStatus: classifyVisaSponsorship(description),
      language: "en",
      remote: true,
    });
  }

  private mapCountryToGeo(country: string): string | undefined {
    // Slugs verified against Jobicy's geo list (/api/v2/remote-jobs?get=locations).
    // Jobicy is a remote-jobs board and only lists these regions; for any country
    // not present (e.g. Saudi Arabia, Qatar, Kuwait) we return undefined so the
    // caller omits `geo` and fetches global remote roles instead of a 400.
    const map: Record<string, string> = {
      AE: "united-arab-emirates", US: "usa", GB: "uk",
      DE: "europe", FR: "europe", ES: "europe", IT: "europe", NL: "europe", IE: "europe",
      CA: "canada", AU: "australia", IN: "asia", SG: "asia", JP: "asia", CN: "asia",
      PK: "asia", EG: "africa", JO: "asia", LB: "asia", IQ: "asia",
    };
    return map[country.toUpperCase()];
  }
}

interface JobicyResponse { jobs?: JobicyJobItem[]; error?: string; }
interface JobicyJobItem {
  id: number; url: string; jobTitle: string; companyName: string;
  companyLogo?: string; jobIndustry?: string[]; jobType?: string;
  jobGeo?: string; jobCity?: string; jobRegion?: string;
  jobExcerpt?: string; jobDescription?: string; pubDate: string;
  annualSalaryMin?: number; annualSalaryMax?: number;
  hourlySalaryMin?: number; hourlySalaryMax?: number; seniority?: string;
}

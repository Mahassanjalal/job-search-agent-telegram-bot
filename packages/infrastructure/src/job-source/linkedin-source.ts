import * as cheerio from "cheerio";
import type { Cheerio } from "cheerio";
import type { AnyNode } from "domhandler";
import { ok, fail, HttpError, createJob, createStableJobId, extractJobSkills, classifyVisaSponsorship, inferSeniority } from "@job-search-bot/core";
import type { IJobSource, JobSourceResult, JobSearchCriteria, IBrowserClient, ILogger, Result } from "@job-search-bot/core";

export interface LinkedInSourceDependencies {
  readonly browserClient: IBrowserClient;
  readonly logger: ILogger;
  readonly maxResults?: number;
  readonly maxDetailFetches?: number;
}

export class LinkedInSource implements IJobSource {
  public readonly name = "linkedin";
  private readonly deps: LinkedInSourceDependencies;

  constructor(deps: LinkedInSourceDependencies) {
    this.deps = deps;
  }

  public async search(criteria: JobSearchCriteria): Promise<Result<JobSourceResult, HttpError>> {
    const query = criteria.query ?? criteria.skills.join(" ");
    this.deps.logger.info({ query, location: criteria.location }, "LinkedInSource.search");

    const searchUrl = this.buildSearchUrl(query, criteria);
    const htmlResult = await this.deps.browserClient.fetchPageHtml(searchUrl, {
      waitForSelector: ".jobs-search__results-list, [data-occludable-job-id], .base-search-card__title",
      timeout: 45_000,
    });

    if (!htmlResult.ok) return fail(htmlResult.error);

    const jobs = await this.parseJobs(htmlResult.value, criteria);
    return ok({ jobs, source: this.name });
  }

  private buildSearchUrl(query: string, criteria: JobSearchCriteria): string {
    const params = new URLSearchParams();
    if (query) params.set("keywords", query);
    if (criteria.location?.city) {
      params.set("location", `${criteria.location.city}, ${criteria.location.country}`);
    } else if (criteria.location?.country) {
      params.set("location", criteria.location.country);
    }
    if (criteria.remote) params.set("f_WT", "2");
    params.set("start", String(criteria.page * 25));
    return `https://www.linkedin.com/jobs/search/?${params.toString()}`;
  }

  private async parseJobs(html: string, criteria: JobSearchCriteria) {
    const $ = cheerio.load(html);
    const jobs: ReturnType<typeof createJob>[] = [];
    const detailCache = new Map<string, string>();
    const maxResults = this.deps.maxResults ?? 15;
    const maxDetailFetches = this.deps.maxDetailFetches ?? 5;
    let detailFetches = 0;

    const cards = $(".jobs-search__results-list li[data-occludable-job-id], ul[data-testid='jobs-list'] li, [data-occludable-job-id]").toArray();

    for (const element of cards) {
      if (jobs.length >= maxResults) break;

      const $el = $(element);
      const jobId = $el.attr("data-occludable-job-id");
      const title = this.findText($el, ["h3.base-search-card__title", ".base-search-card__title", "h3"]);
      const company = this.findText($el, ["h4.base-search-card__subtitle", ".base-search-card__subtitle", "h4"]);
      const locationText = this.findText($el, ["span.job-search-card__location", ".job-search-card__location", ".base-search-card__metadata"]);
      const datetime = $el.find("time").attr("datetime") ?? "";
      const postedAt = this.parseDatetime(datetime);

      const link = $el.find("a.base-card__full-link, a.base-card__absolute-link").attr("href");
      const url = this.resolveUrl(jobId, link);

      if (!title || !company || !url) continue;

      let description = this.findText($el, [".job-search-card__description", ".base-search-card__description"]);
      if (!description && detailFetches < maxDetailFetches) {
        const cached = detailCache.get(url);
        if (cached) {
          description = cached;
        } else {
          const detail = await this.fetchDetailDescription(url);
          if (detail.ok) {
            description = detail.value;
            detailCache.set(url, description);
            detailFetches++;
          }
        }
      }

      const remote = /remote|work from home|virtual/i.test(`${locationText} ${title}`);
      const employmentType = this.inferEmploymentType(title, description);

      try {
        const job = createJob({
          id: createStableJobId({ source: this.name, title, company, postedAt, url }),
          title,
          company,
          description: description || `${title} at ${company}`,
          url,
          location: this.parseLocation(locationText, criteria.location?.country, remote),
          salary: undefined,
          employmentType,
          skills: extractJobSkills(description),
          experience: inferSeniority(title, description),
          postedAt,
          source: this.name,
          companyPriority: 0,
          visaSponsorship: false,
          visaSponsorshipStatus: classifyVisaSponsorship(description),
          language: criteria.language ?? "en",
          remote,
        });
        jobs.push(job);
      } catch (error) {
        this.deps.logger.warn({ error: error instanceof Error ? error.message : String(error), title, company }, "LinkedInSource: failed to map job");
      }
    }

    return jobs;
  }

  private async fetchDetailDescription(url: string): Promise<Result<string, HttpError>> {
    this.deps.logger.debug({ url }, "LinkedInSource.fetchDetailDescription");
    return this.deps.browserClient.fetchPageHtml(url, {
      waitForSelector: ".description__text, .show-more-less-html__markup, .decorated-job-posting__details",
      timeout: 30_000,
    });
  }

  private findText($el: Cheerio<AnyNode>, selectors: string[]): string {
    for (const selector of selectors) {
      const text = $el.find(selector).first().text().trim();
      if (text) return text;
    }
    return "";
  }

  private resolveUrl(jobId: string | undefined, link: string | undefined): string {
    if (link?.startsWith("http")) return link;
    if (jobId) return `https://www.linkedin.com/jobs/view/${jobId}/`;
    if (link) return `https://www.linkedin.com${link.startsWith("/") ? "" : "/"}${link}`;
    return "";
  }

  private parseDatetime(datetime: string): string {
    if (datetime) {
      const parsed = new Date(datetime);
      if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
    }
    return new Date(0).toISOString();
  }

  private inferEmploymentType(title: string, description: string): "full-time" | "part-time" | "contract" | "freelance" | "internship" | "temporary" {
    const text = `${title} ${description}`.toLowerCase();
    if (text.includes("part-time") || text.includes("part time")) return "part-time";
    if (text.includes("contract")) return "contract";
    if (text.includes("freelance")) return "freelance";
    if (text.includes("internship") || text.includes("intern ")) return "internship";
    if (text.includes("temporary")) return "temporary";
    return "full-time";
  }

  private parseLocation(text: string, fallbackCountry?: string, remote = false) {
    const parts = text.split(",").map((p) => p.trim());
    const city = parts[0] || "Unknown";
    const inferredCountry = parts[0] ? this.inferCountry(parts[0]) : undefined;
    const country = this.inferCountry(text) ?? inferredCountry ?? fallbackCountry ?? "ZZ";
    return { city, country: country.toUpperCase(), remote };
  }

  private inferCountry(text?: string): string | undefined {
    if (!text) return undefined;
    const map: Record<string, string> = {
      "united states": "US", "usa": "US", "us": "US", "america": "US",
      "united kingdom": "GB", "uk": "GB", "england": "GB", "london": "GB",
      "canada": "CA", "germany": "DE", "france": "FR", "netherlands": "NL",
      "australia": "AU", "india": "IN", "singapore": "SG", "japan": "JP",
      "dubai": "AE", "uae": "AE", "united arab emirates": "AE", "riyadh": "SA", "saudi arabia": "SA", "saudi": "SA", "qatar": "QA",
    };
    const lower = text.toLowerCase();
    for (const [keyword, code] of Object.entries(map)) {
      if (lower.includes(keyword)) return code;
    }
    return undefined;
  }
}

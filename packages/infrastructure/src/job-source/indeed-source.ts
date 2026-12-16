import * as cheerio from "cheerio";
import type { Cheerio } from "cheerio";
import type { AnyNode } from "domhandler";
import { ok, fail, HttpError, createJob, createStableJobId, extractJobSkills, classifyVisaSponsorship, inferSeniority } from "@job-search-bot/core";
import type { IJobSource, JobSourceResult, JobSearchCriteria, IBrowserClient, ILogger, Result } from "@job-search-bot/core";

export interface IndeedSourceDependencies {
  readonly browserClient: IBrowserClient;
  readonly logger: ILogger;
}

export class IndeedSource implements IJobSource {
  public readonly name = "indeed";
  private readonly deps: IndeedSourceDependencies;

  constructor(deps: IndeedSourceDependencies) {
    this.deps = deps;
  }

  public async search(criteria: JobSearchCriteria): Promise<Result<JobSourceResult, HttpError>> {
    const query = criteria.query ?? criteria.skills.join(" ");
    this.deps.logger.info({ query, location: criteria.location }, "IndeedSource.search");

    const searchUrl = this.buildSearchUrl(query, criteria);
    const htmlResult = await this.deps.browserClient.fetchPageHtml(searchUrl, {
      waitForSelector:
        "#resultsCol, .jobsearch-ResultsList, [data-testid='jobs-list'], .job_seen_beacon, [data-testid='jobListing']",
      timeout: 45_000,
    });

    if (!htmlResult.ok) return fail(htmlResult.error);

    const jobs = this.parseJobs(htmlResult.value, criteria);
    return ok({ jobs, source: this.name });
  }

  private buildSearchUrl(query: string, criteria: JobSearchCriteria): string {
    const domain = this.getDomain(criteria.location?.country);
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (criteria.location?.city) {
      params.set("l", criteria.location.city);
    } else if (criteria.location?.country) {
      params.set("l", criteria.location.country);
    }
    if (criteria.remote) params.set("remotejob", "1");
    params.set("limit", String(criteria.limit ?? 20));
    return `https://${domain}/jobs?${params.toString()}`;
  }

  private getDomain(country?: string): string {
    const map: Record<string, string> = {
      US: "www.indeed.com", GB: "uk.indeed.com", CA: "ca.indeed.com", DE: "de.indeed.com",
      FR: "fr.indeed.com", AU: "au.indeed.com", IN: "in.indeed.com", SG: "sg.indeed.com",
      AE: "ae.indeed.com", SA: "sa.indeed.com", QA: "qa.indeed.com", KW: "kw.indeed.com",
    };
    return map[country?.toUpperCase() ?? "US"] ?? "www.indeed.com";
  }

  private parseJobs(html: string, criteria: JobSearchCriteria) {
    const $ = cheerio.load(html);
    const jobs: ReturnType<typeof createJob>[] = [];

    const cards = $(
      [
        ".job_seen_beacon",
        "[data-testid='job-title']",
        ".slider_item",
        "div[data-jk]",
        ".result",
      ].join(", "),
    );

    cards.each((_, element) => {
      const $el = $(element);
      const title = this.findText($el, ["h2 a span", "a[data-jk] span", ".jobTitle span", "h2 a", ".jobTitle"]);
      const company = this.findText($el, ["span[data-testid='company-name']", ".companyName", ".company_name", "[data-testid='company-name']"]);
      const locationText = this.findText($el, ["div[data-testid='job-location']", ".companyLocation", ".jobsearch-JobInfoHeader-iconLabel"]);
      const summary = this.findText($el, ["div[data-testid='job-summary']", ".job-snippet", ".jobCardShelfContainer ~ div", ".summary"]);

      const jk = $el.find("a[data-jk]").attr("data-jk") ?? $el.attr("data-jk") ?? "";
      const href = $el.find("a").attr("href") ?? "";
      const url = this.resolveUrl(jk, href, criteria.location?.country);

      const postedText = this.findText($el, ["span[data-testid='job-age']", ".date", ".job-age-wrapper", ".metadata"]);
      const postedAt = this.parsePostedAt(postedText);

      const salaryText = this.findText($el, [".salary-snippet-container", ".estimated-salary", ".salary-snippet", ".metadata .salaryOnly"]);
      const salary = this.parseSalary(salaryText);

      const remote = /remote|work from home/i.test(`${locationText} ${summary} ${title}`);
      const employmentType = this.inferEmploymentType($el, summary);

      if (!title || !company || !url) return;

      const safeUrl = url;
      try {
        const job = createJob({
          id: createStableJobId({ source: this.name, title, company, postedAt, url: safeUrl }),
          title,
          company,
          description: summary || `${title} at ${company}`,
          url: safeUrl,
          location: this.parseLocation(locationText, criteria.location?.country, remote),
          salary,
          employmentType,
          skills: extractJobSkills(summary),
          experience: inferSeniority(title, summary),
          postedAt,
          source: this.name,
          companyPriority: 0,
          visaSponsorship: false,
          visaSponsorshipStatus: classifyVisaSponsorship(summary),
          language: criteria.language ?? "en",
          remote,
        });
        jobs.push(job);
      } catch (error) {
        this.deps.logger.warn({ error: error instanceof Error ? error.message : String(error), title, company }, "IndeedSource: failed to map job");
      }
    });

    return jobs;
  }

  private findText($el: Cheerio<AnyNode>, selectors: string[]): string {
    for (const selector of selectors) {
      const text = $el.find(selector).first().text().trim();
      if (text) return text;
    }
    return "";
  }

  private resolveUrl(jk: string, href: string, country?: string): string {
    if (jk) return `https://${this.getDomain(country)}/viewjob?jk=${jk}`;
    if (href) {
      const domain = this.getDomain(country);
      if (href.startsWith("http")) return href;
      return `https://${domain}${href.startsWith("/") ? "" : "/"}${href}`;
    }
    return "";
  }

  private parsePostedAt(text: string): string {
    const now = new Date();
    const lower = text.toLowerCase();

    if (lower.includes("today") || lower.includes("just posted") || lower.includes("now")) {
      return now.toISOString();
    }

    const dayMatch = lower.match(/(\d+)\+?\s+day/i);
    if (dayMatch) {
      const days = Number.parseInt(dayMatch[1]!, 10);
      const date = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
      return date.toISOString();
    }

    const hourMatch = lower.match(/(\d+)\+?\s+hour/i);
    if (hourMatch) {
      const hours = Number.parseInt(hourMatch[1]!, 10);
      const date = new Date(now.getTime() - hours * 60 * 60 * 1000);
      return date.toISOString();
    }

    return new Date(0).toISOString();
  }

  private parseSalary(text: string) {
    if (!text) return undefined;
    const match = text.match(/(?:USD?|[$€£])?\s*(\d{1,3}(?:,\d{3})+|\d+)(k|m)?(?:\s*[-–]\s*(?:USD?|[$€£])?\s*(\d{1,3}(?:,\d{3})+|\d+)(k|m)?)?/i);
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

    const currency = text.includes("€") ? "EUR" : text.includes("£") ? "GBP" : "USD";
    return { min, max: max >= min ? max : min, currency };
  }

  private inferEmploymentType($el: Cheerio<AnyNode>, summary: string): "full-time" | "part-time" | "contract" | "freelance" | "internship" | "temporary" {
    const labelText = this.findText($el, [".jobLabel", ".jobType-label", ".metadata", ".jobCardShelfItem"]);
    const text = `${labelText} ${summary}`.toLowerCase();
    if (text.includes("part-time") || text.includes("part time")) return "part-time";
    if (text.includes("contract")) return "contract";
    if (text.includes("freelance")) return "freelance";
    if (text.includes("internship") || text.includes("intern")) return "internship";
    if (text.includes("temporary") || text.includes("temp")) return "temporary";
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
      "canada": "CA", "toronto": "CA", "vancouver": "CA",
      "germany": "DE", "berlin": "DE", "france": "FR", "paris": "FR",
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

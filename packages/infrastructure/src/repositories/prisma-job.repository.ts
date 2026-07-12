import { ok, fail, DatabaseError, JobSchema } from "@job-search-bot/core";
import type { IJobRepository, JobSearchResult, Job, JobSearchCriteria, ILogger, Result } from "@job-search-bot/core";
import { getPrismaClient } from "../prisma/prisma.client.js";

export interface PrismaJobRepositoryDependencies {
  readonly logger: ILogger;
}

export class PrismaJobRepository implements IJobRepository {
  private readonly prisma = getPrismaClient();

  constructor(private readonly deps: PrismaJobRepositoryDependencies) {}

  public async findById(id: string): Promise<Result<Job, DatabaseError>> {
    try {
      const record = await this.prisma.job.findUnique({ where: { id } });
      if (!record) {
        return fail(new DatabaseError("NOT_FOUND", `Job not found: ${id}`, { id }));
      }
      return ok(this.mapToJob(record));
    } catch (error) {
      this.deps.logger.error({ id, error: error instanceof Error ? error.message : String(error) }, "PrismaJobRepository.findById failed");
      return fail(new DatabaseError("QUERY_ERROR", "Failed to find job", { id }, true));
    }
  }

  public async search(criteria: JobSearchCriteria): Promise<Result<JobSearchResult, DatabaseError>> {
    try {
      const where: Record<string, unknown> = {};

      if (criteria.skills.length > 0) {
        where.skills = { contains: criteria.skills[0] };
      }
      if (criteria.remote !== undefined) where.remote = criteria.remote;
      if (criteria.employmentType) where.employmentType = criteria.employmentType;
      if (criteria.visaSponsorship !== undefined) where.visaSponsorship = criteria.visaSponsorship;
      if (criteria.language) where.language = criteria.language;

      const total = await this.prisma.job.count({ where: where as never });
      const records = await this.prisma.job.findMany({
        where: where as never,
        orderBy: { postedAt: "desc" },
        skip: criteria.page * criteria.limit,
        take: criteria.limit,
      });

      return ok({
        jobs: records.map((r) => this.mapToJob(r as unknown as Record<string, unknown>)),
        total,
        page: criteria.page,
        totalPages: Math.ceil(total / criteria.limit),
      });
    } catch (error) {
      this.deps.logger.error({ error: error instanceof Error ? error.message : String(error) }, "PrismaJobRepository.search failed");
      return fail(new DatabaseError("SEARCH_ERROR", "Failed to search jobs", { criteria }, true));
    }
  }

  public async save(job: Job): Promise<Result<Job, DatabaseError>> {
    try {
      const rec = this.mapToPrisma(job);
      await this.prisma.$executeRawUnsafe(
        `INSERT OR REPLACE INTO jobs (id, title, company, description, url, location_city, location_country, salary_min, salary_max, salary_currency, employment_type, skills, experience, posted_at, source, company_priority, visa_sponsorship, language, remote, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
        rec.id, rec.title, rec.company, rec.description, rec.url,
        rec.locationCity, rec.locationCountry,
        rec.salaryMin, rec.salaryMax, rec.salaryCurrency,
        rec.employmentType, rec.skills, rec.experience,
        rec.postedAt, rec.source, rec.companyPriority,
        rec.visaSponsorship ? 1 : 0, rec.language, rec.remote ? 1 : 0,
      );
      return ok(job);
    } catch (error) {
      this.deps.logger.error({ jobId: job.id, error: error instanceof Error ? error.message : String(error) }, "PrismaJobRepository.save failed");
      return fail(new DatabaseError("SAVE_ERROR", `Failed to save job: ${job.id}`, { jobId: job.id }, true));
    }
  }

  public async saveMany(jobs: readonly Job[]): Promise<Result<readonly Job[], DatabaseError>> {
    const saved: Job[] = [];
    try {
      for (const job of jobs) {
        const existing = await this.findById(job.id);
        if (existing.ok) {
          this.deps.logger.debug({ jobId: job.id }, "PrismaJobRepository.saveMany: skipping duplicate");
          continue;
        }
        const result = await this.save(job);
        if (result.ok) {
          saved.push(result.value);
        } else {
          this.deps.logger.error({ jobId: job.id, error: result.error.message }, "PrismaJobRepository.saveMany: failed to save job");
        }
      }
      return ok(saved);
    } catch (error) {
      this.deps.logger.error({ error: error instanceof Error ? error.message : String(error) }, "PrismaJobRepository.saveMany failed");
      return fail(new DatabaseError("BATCH_SAVE_ERROR", "Failed to save jobs", { count: jobs.length }, true));
    }
  }

  public async delete(id: string): Promise<Result<void, DatabaseError>> {
    try {
      await this.prisma.job.delete({ where: { id } });
      return ok(undefined);
    } catch (error) {
      this.deps.logger.error({ id, error: error instanceof Error ? error.message : String(error) }, "PrismaJobRepository.delete failed");
      return fail(new DatabaseError("DELETE_ERROR", `Failed to delete job: ${id}`, { id }));
    }
  }

  private mapToJob(record: Record<string, unknown>): Job {
    return JobSchema.parse({
      id: record.id,
      title: record.title,
      company: record.company,
      description: record.description,
      url: record.url,
      location: {
        city: record.locationCity ?? record.location_city,
        country: record.locationCountry ?? record.location_country,
        remote: record.remote === true || record.remote === 1,
      },
      salary: record.salaryMin || record.salary_min
        ? {
            min: (record.salaryMin ?? record.salary_min ?? 0) as number,
            max: (record.salaryMax ?? record.salary_max ?? 0) as number,
            currency: (record.salaryCurrency ?? record.salary_currency ?? "USD") as string,
          }
        : undefined,
      employmentType: (record.employmentType ?? record.employment_type) as string,
      skills: JSON.parse((record.skills ?? "[]") as string) as string[],
      experience: (record.experience ?? undefined) as string | undefined,
      postedAt: typeof (record.postedAt ?? record.posted_at) === "string"
        ? (record.postedAt ?? record.posted_at) as string
        : new Date((record.postedAt ?? record.posted_at) as Date).toISOString(),
      source: record.source as string,
      companyPriority: (record.companyPriority ?? record.company_priority ?? 0) as number,
      visaSponsorship: record.visaSponsorship === true || record.visaSponsorship === 1 || (record.visa_sponsorship === 1),
      language: record.language as string,
      remote: record.remote === true || record.remote === 1,
    });
  }

  private mapToPrisma(job: Job): Record<string, unknown> {
    return {
      id: job.id,
      title: job.title,
      company: job.company,
      description: job.description,
      url: job.url,
      locationCity: job.location.city,
      locationCountry: job.location.country,
      salaryMin: job.salary?.min ?? null,
      salaryMax: job.salary?.max ?? null,
      salaryCurrency: job.salary?.currency ?? null,
      employmentType: job.employmentType,
      skills: JSON.stringify(job.skills),
      experience: job.experience ?? null,
      postedAt: new Date(job.postedAt).toISOString(),
      source: job.source,
      companyPriority: job.companyPriority,
      visaSponsorship: job.visaSponsorship,
      language: job.language,
      remote: job.remote,
    };
  }
}

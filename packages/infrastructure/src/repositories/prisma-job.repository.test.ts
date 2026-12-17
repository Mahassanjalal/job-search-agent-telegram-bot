import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import { createJob, createJobSearchCriteria } from "@job-search-bot/core";
import { PrismaJobRepository } from "./prisma-job.repository.js";

const databasePath = resolve(process.cwd(), "src/prisma/data", "job-search-test-" + process.pid + ".db");
const databaseUrl = "file:" + databasePath;
let prisma: PrismaClient;
let repository: PrismaJobRepository;
const logger = { info: () => undefined, warn: () => undefined, error: () => undefined, debug: () => undefined };

beforeAll(async () => {
  mkdirSync(resolve(process.cwd(), "src/prisma/data"), { recursive: true });
  prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT NOT NULL PRIMARY KEY, title TEXT NOT NULL, company TEXT NOT NULL, description TEXT NOT NULL,
      url TEXT NOT NULL, location_city TEXT NOT NULL, location_country TEXT NOT NULL DEFAULT 'ZZ',
      salary_min REAL, salary_max REAL, salary_currency TEXT, employment_type TEXT NOT NULL DEFAULT 'full-time',
      skills TEXT NOT NULL DEFAULT '[]', experience TEXT, posted_at DATETIME NOT NULL, source TEXT NOT NULL,
      company_priority INTEGER NOT NULL DEFAULT 0, visa_sponsorship BOOLEAN NOT NULL DEFAULT false,
      visa_sponsorship_status TEXT NOT NULL DEFAULT 'unknown', language TEXT NOT NULL DEFAULT 'en',
      remote BOOLEAN NOT NULL DEFAULT false, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
  repository = new PrismaJobRepository({ logger: logger as never, prisma });
});
beforeEach(async () => { await prisma.$executeRawUnsafe("DELETE FROM jobs"); });
afterAll(async () => { await prisma.$disconnect(); rmSync(databasePath, { force: true }); });

function job(id: string, opts: { salary?: { min: number; max: number; currency: string }; status: "available" | "not_available" | "unknown"; visaBoolean?: boolean }) {
  return createJob({
    id, title: "Backend Engineer", company: "Example", description: "TypeScript role",
    url: `https://example.com/${id}`, location: { city: "Riyadh", country: "SA", remote: false },
    salary: opts.salary, employmentType: "full-time", skills: ["typescript"], postedAt: new Date().toISOString(),
    source: "fixture", companyPriority: 0, visaSponsorship: opts.visaBoolean ?? false,
    visaSponsorshipStatus: opts.status, language: "en",
  });
}

describe("PrismaJobRepository candidate hard filters", () => {
  it("requires explicit sponsorship evidence but keeps salary-unknown jobs in currency-filtered searches", async () => {
    await repository.saveMany([
      job("confirmed-sar", { salary: { min: 7_000, max: 8_000, currency: "SAR" }, status: "available" }),
      job("legacy-boolean-only", { salary: { min: 7_000, max: 8_000, currency: "SAR" }, status: "unknown", visaBoolean: true }),
      job("confirmed-no-salary", { status: "available" }),
      job("confirmed-usd", { salary: { min: 7_000, max: 8_000, currency: "USD" }, status: "available" }),
    ]);
    const result = await repository.search(createJobSearchCriteria({
      visaSponsorship: true,
      salary: { min: 6_000, max: 9_000, currency: "SAR" },
      page: 0,
      limit: 20,
    }));
    expect(result.unwrap().jobs.map((item) => item.id).sort()).toEqual(["confirmed-no-salary", "confirmed-sar"]);
  });
});

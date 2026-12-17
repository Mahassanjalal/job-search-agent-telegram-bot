import { describe, expect, it, vi } from "vitest";
import { ok } from "@job-search-bot/core";
import { JobIngestionService } from "./job-ingestion.service.js";

describe("JobIngestionService privacy", () => {
  it("does not write raw candidate search criteria to application logs", async () => {
    const logger = {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
    };
    const service = new JobIngestionService({
      jobRepository: {
        saveMany: vi.fn(async () => ok([])),
      } as never,
      jobSources: [{
        name: "test-source",
        search: vi.fn(async () => ok({
          jobs: [],
          total: 0,
          page: 0,
          totalPages: 0,
        })),
      }] as never,
      logger: logger as never,
    });

    await service.fetchAndPersist({
      userId: "user-123",
      query: "confidential target role",
      skills: ["PrivateSkill"],
      location: "Private Candidate City",
      remote: true,
      maxResults: 10,
    });

    const logged = JSON.stringify([
      logger.info.mock.calls,
      logger.warn.mock.calls,
      logger.error.mock.calls,
    ]);
    expect(logged).not.toContain("confidential target role");
    expect(logged).not.toContain("PrivateSkill");
    expect(logged).not.toContain("Private Candidate City");
    expect(logged).toContain('"skillCount":1');
  });
});

import { HttpError } from "@job-search-bot/core";

describe("JobIngestionService source resilience", () => {
  const logger = () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() });
  const repository = () => ({ saveMany: vi.fn(async () => ok([])) });

  it("isolates failed providers and keeps results from healthy providers", async () => {
    const good = {
      name: "healthy",
      search: vi.fn(async () => ok({ jobs: [], source: "healthy" })),
    };
    const bad = {
      name: "unavailable",
      search: vi.fn(async () => ({ ok: false as const, error: new HttpError("provider down", {}, 503, true) })),
    };
    const service = new JobIngestionService({
      jobRepository: repository() as never,
      jobSources: [good, bad] as never,
      logger: logger() as never,
      maxSourceRetries: 0,
    });

    const result = await service.fetchAndPersist({ userId: "u1", query: "engineer", maxResults: 10 });

    expect(good.search).toHaveBeenCalledOnce();
    expect(bad.search).toHaveBeenCalledOnce();
    expect(result.failed).toEqual([{ source: "unavailable", error: "provider down" }]);
    expect(result.fetched).toBe(0);
  });

  it("opens a provider circuit after consecutive permanent failures and skips it during cooldown", async () => {
    const source = {
      name: "flaky",
      search: vi.fn(async () => ({ ok: false as const, error: new HttpError("bad request", {}, 400, false) })),
    };
    const service = new JobIngestionService({
      jobRepository: repository() as never,
      jobSources: [source] as never,
      logger: logger() as never,
      maxSourceRetries: 0,
      circuitBreakerThreshold: 2,
      circuitBreakerCooldownMs: 60_000,
    });
    const request = { userId: "u1", query: "engineer", maxResults: 10 };

    await service.fetchAndPersist(request);
    await service.fetchAndPersist(request);
    const skipped = await service.fetchAndPersist(request);

    expect(source.search).toHaveBeenCalledTimes(2);
    expect(skipped.failed[0]?.error).toContain("Circuit breaker open");
  });

  it("bounds a source call with a timeout", async () => {
    const source = { name: "stalled", search: vi.fn(() => new Promise<never>(() => {})) };
    const service = new JobIngestionService({
      jobRepository: repository() as never,
      jobSources: [source] as never,
      logger: logger() as never,
      sourceTimeoutMs: 5,
      maxSourceRetries: 0,
    });

    const result = await service.fetchAndPersist({ userId: "u1", query: "engineer", maxResults: 10 });

    expect(result.failed[0]?.error).toContain("timed out");
  });
});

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

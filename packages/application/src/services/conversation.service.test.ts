import { describe, it, expect, vi } from "vitest";
import { ConversationService } from "./conversation.service.js";
import type { IConversationRepository, ConversationSession } from "@job-search-bot/core";
import { ok, fail, DatabaseError } from "@job-search-bot/core";
import type { JobEntryDto } from "@job-search-bot/application";

function makeSession(context: Record<string, unknown> = {}): ConversationSession {
  return {
    id: "s1",
    userId: "u1",
    chatId: "c1",
    context,
    lastMessageAt: "2024-01-01T00:00:00.000Z",
    turnCount: 1,
    createdAt: "2024-01-01T00:00:00.000Z",
  };
}

function makeJob(overrides: Partial<JobEntryDto> = {}): JobEntryDto {
  return {
    id: "j1",
    title: "React Developer",
    company: "Acme",
    location: "Dubai, AE",
    employmentType: "Full-time",
    url: "https://example.com/1",
    score: 0.9,
    postedAt: "2024-06-15T10:00:00.000Z",
    ...overrides,
  };
}

function makeRepo(stored: ConversationSession): IConversationRepository {
  let session = stored;
  return {
    findByUserAndChat: vi.fn(async () => ok(session)) as never,
    save: vi.fn(async (s: ConversationSession) => { session = s; return ok(s); }) as never,
    deleteOlderThan: vi.fn(async () => ok(0)) as never,
  } as unknown as IConversationRepository;
}

describe("ConversationService search-state storage", () => {
  it("round-trips a stored search state via getSearchState", async () => {
    const repo = makeRepo(makeSession());
    const svc = new ConversationService({ conversationRepository: repo, logger: {} as never });

    const state = {
      userId: "u1",
      chatId: "c1",
      query: "react dubai",
      page: 0,
      pageSize: 10,
      total: 50,
      jobs: [makeJob(), makeJob({ id: "j2", title: "Vue Developer" })],
    };

    await svc.storeSearchState("u1", "c1", state);
    const loaded = await svc.getSearchState("u1", "c1");

    expect(loaded).not.toBeNull();
    expect(loaded?.query).toBe("react dubai");
    expect(loaded?.total).toBe(50);
    expect(loaded?.jobs).toHaveLength(2);
    expect(loaded?.jobs[1]?.title).toBe("Vue Developer");
  });

  it("returns null when no state exists", async () => {
    const repo = makeRepo(makeSession());
    const svc = new ConversationService({ conversationRepository: repo, logger: {} as never });
    expect(await svc.getSearchState("u1", "c1")).toBeNull();
  });

  it("overwrites the previous search state on a new store", async () => {
    const repo = makeRepo(makeSession());
    const svc = new ConversationService({ conversationRepository: repo, logger: {} as never });

    await svc.storeSearchState("u1", "c1", {
      userId: "u1", chatId: "c1", query: "first", page: 0, pageSize: 10, total: 5, jobs: [makeJob()],
    });
    await svc.storeSearchState("u1", "c1", {
      userId: "u1", chatId: "c1", query: "second", page: 0, pageSize: 10, total: 8, jobs: [makeJob()],
    });

    const loaded = await svc.getSearchState("u1", "c1");
    expect(loaded?.query).toBe("second");
    expect(loaded?.total).toBe(8);
  });

  it("returns null when the repository errors", async () => {
    const failingRepo = {
      findByUserAndChat: vi.fn(async () => fail(new DatabaseError("QUERY_ERROR", "db", {}))),
      save: vi.fn(async () => ok(makeSession())),
      deleteOlderThan: vi.fn(async () => ok(0)),
    } as unknown as IConversationRepository;
    const svc = new ConversationService({ conversationRepository: failingRepo, logger: {} as never });
    expect(await svc.getSearchState("u1", "c1")).toBeNull();
  });
});

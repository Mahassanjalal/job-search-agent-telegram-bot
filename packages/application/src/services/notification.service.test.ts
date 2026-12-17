import { describe, expect, it, vi } from "vitest";
import { createUserProfile, ok } from "@job-search-bot/core";
import { NotificationService } from "./notification.service.js";

function profile() {
  return createUserProfile({
    userId: "telegram-user-1",
    telegramChatId: "telegram-chat-1",
    skills: ["TypeScript", "Node.js"],
    preferredRemote: false,
    maxSearchDistance: 50,
    visaSponsorship: true,
    language: "en",
    companyPriorities: [],
    notificationEnabled: true,
    searchInterval: "daily",
  });
}

const matchingJob = {
  id: "job-1",
  title: "Senior Backend Engineer",
  company: "Example Ltd",
  location: "Riyadh, SA",
  employmentType: "full-time",
  url: "https://example.com/jobs/1",
  score: 0.9,
  postedAt: new Date().toISOString(),
};

function makeLogger() {
  return { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn(), child: vi.fn() };
}

function makeService(options?: {
  jobs?: typeof matchingJob[];
  enqueue?: (message: unknown) => Promise<unknown>;
  save?: (profile: unknown) => Promise<unknown>;
  profile?: Partial<ReturnType<typeof profile>>;
}) {
  const candidate = { ...profile(), ...options?.profile };
  const enqueue = vi.fn(options?.enqueue ?? (async () => ok(true)));
  const save = vi.fn(options?.save ?? (async (value: unknown) => ok(value)));
  const service = new NotificationService({
    userRepository: {
      findSubscribed: vi.fn(async () => ok([candidate])),
      save,
    } as never,
    outboxRepository: { enqueue } as never,
    jobIngestionService: {
      fetchAndPersist: vi.fn(async () => ({
        fetched: options?.jobs?.length ?? 1,
        unique: options?.jobs?.length ?? 1,
        inserted: options?.jobs?.length ?? 1,
        failed: [],
      })),
    } as never,
    jobSearchService: {
      searchJobs: vi.fn(async () => ({
        jobs: options?.jobs ?? [matchingJob],
        total: options?.jobs?.length ?? 1,
        source: "test",
      })),
    } as never,
    logger: makeLogger() as never,
  });
  return { service, enqueue, save };
}

describe("NotificationService durable scheduling", () => {
  it("enqueues a job with a stable per-user idempotency key", async () => {
    const { service, enqueue, save } = makeService();

    const summary = await service.runDueNotifications();

    expect(summary).toEqual({ checked: 1, due: 1, queued: 1, failed: 0 });
    expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({
      idempotencyKey: "job-alert:telegram-user-1:job-1",
      userId: "telegram-user-1",
      chatId: "telegram-chat-1",
    }));
    expect(save).toHaveBeenCalledOnce();
  });

  it("does not count an already-enqueued idempotency key as new work", async () => {
    const { service, enqueue } = makeService({
      enqueue: async () => ok(false),
    });

    const summary = await service.runDueNotifications();

    expect(summary.queued).toBe(0);
    expect(summary.failed).toBe(0);
    expect(enqueue).toHaveBeenCalledOnce();
  });

  it("does not advance the schedule when durable enqueue fails", async () => {
    const { service, save } = makeService({
      enqueue: async () => ({ ok: false, error: new Error("database unavailable") }),
    });

    const summary = await service.runDueNotifications();

    expect(summary.failed).toBe(1);
    expect(save).not.toHaveBeenCalled();
  });

  it("does not enqueue or send when there are no matches but advances the search window", async () => {
    const { service, enqueue, save } = makeService({ jobs: [] });

    const summary = await service.runDueNotifications();

    expect(summary).toEqual({ checked: 1, due: 1, queued: 0, failed: 0 });
    expect(enqueue).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledOnce();
  });

  it("does not repeatedly scan a subscribed profile with no usable criteria", async () => {
    const { service, enqueue, save } = makeService({
      profile: { skills: [], preferredLocation: undefined },
    });

    const summary = await service.runDueNotifications();

    expect(summary).toEqual({ checked: 1, due: 1, queued: 0, failed: 0 });
    expect(enqueue).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledWith(expect.objectContaining({
      lastNotificationAt: expect.any(String),
    }));
  });

  it("allows remote-only profiles to search without skills or a location", async () => {
    const { service, enqueue } = makeService({
      profile: { skills: [], preferredRemote: true },
    });

    const summary = await service.runDueNotifications();

    expect(summary.queued).toBe(1);
    expect(enqueue).toHaveBeenCalledOnce();
  });

  it("caps a single candidate scan at ten durable alerts", async () => {
    const jobs = Array.from({ length: 15 }, (_, index) => ({
      ...matchingJob,
      id: "job-" + (index + 1),
    }));
    const { service, enqueue } = makeService({ jobs });

    const summary = await service.runDueNotifications();

    expect(summary.queued).toBe(10);
    expect(enqueue).toHaveBeenCalledTimes(10);
  });
});

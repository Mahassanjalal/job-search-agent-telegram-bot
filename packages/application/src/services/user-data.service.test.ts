import { describe, expect, it, vi } from "vitest";
import { ok } from "@job-search-bot/core";
import { UserDataService } from "./user-data.service.js";

describe("UserDataService", () => {
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };

  it("exports only the requested user's data through the repository boundary", async () => {
    const payload = { exportedAt: "2026-12-16T00:00:00.000Z", profile: null, savedSearches: [], conversations: [], usageMetrics: [], searchHistory: [], notifications: [] };
    const userRepository = { exportData: vi.fn(async () => ok(payload)), delete: vi.fn(async () => ok(undefined)) };
    const service = new UserDataService({ userRepository: userRepository as never, logger: logger as never });
    await expect(service.exportUserData("user-1")).resolves.toEqual(payload);
    expect(userRepository.exportData).toHaveBeenCalledWith("user-1");
  });

  it("deletes user-owned data and propagates repository failures", async () => {
    const userRepository = { exportData: vi.fn(), delete: vi.fn(async () => ok(undefined)) };
    const service = new UserDataService({ userRepository: userRepository as never, logger: logger as never });
    await expect(service.deleteUserData("user-1")).resolves.toBeUndefined();
    expect(userRepository.delete).toHaveBeenCalledWith("user-1");
    userRepository.delete.mockImplementationOnce(async () => ({ ok: false as const, error: new Error("database unavailable") }) as never);
    await expect(service.deleteUserData("user-1")).rejects.toThrow("database unavailable");
  });
});

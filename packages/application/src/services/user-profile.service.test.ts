import { describe, expect, it, vi } from "vitest";
import { ok, createUserProfile } from "@job-search-bot/core";
import { UserProfileService } from "./user-profile.service.js";
import { UpdateProfileRequestDtoSchema } from "../dto/user-profile.dto.js";

const existing = () => createUserProfile({
  userId: "telegram-user-1",
  telegramChatId: "telegram-chat-1",
  skills: ["typescript"],
  experience: "5 years",
  preferredSalary: { min: 5_000, max: 8_000, currency: "SAR" },
  preferredLocation: { city: "Riyadh", country: "SA", remote: false },
  preferredEmploymentType: "full-time",
  preferredRemote: true,
  maxSearchDistance: 50,
  visaSponsorship: true,
  language: "en",
  companyPriorities: [],
  notificationEnabled: true,
  searchInterval: "daily",
});

function setup() {
  const saved: unknown[] = [];
  const repository = {
    findById: vi.fn(async () => ok(existing())),
    save: vi.fn(async (profile) => { saved.push(profile); return ok(profile); }),
  };
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
  return { service: new UserProfileService({ userRepository: repository as never, logger: logger as never }), repository, saved };
}

describe("UserProfileService partial updates", () => {
  it("preserves omitted values and explicit false values", async () => {
    const { service, repository, saved } = setup();
    const request = UpdateProfileRequestDtoSchema.parse({
      userId: "telegram-user-1",
      preferredRemote: false,
      notificationEnabled: false,
    });
    await service.updateProfile(request, "-100-group-chat");
    const profile = saved[0] as ReturnType<typeof existing>;
    expect(profile.skills).toEqual(["typescript"]);
    expect(profile.preferredLocation?.city).toBe("Riyadh");
    expect(profile.preferredRemote).toBe(false);
    expect(profile.notificationEnabled).toBe(false);
    expect(profile.telegramChatId).toBe("telegram-chat-1");
    expect(repository.save).toHaveBeenCalledOnce();
  });

  it("supports explicit clearing of nullable profile fields", async () => {
    const { service, saved } = setup();
    await service.updateProfile(UpdateProfileRequestDtoSchema.parse({
      userId: "telegram-user-1",
      experience: null,
      preferredLocation: null,
      clearPreferredSalary: true,
      skills: [],
    }));
    const profile = saved[0] as ReturnType<typeof existing>;
    expect(profile.experience).toBeUndefined();
    expect(profile.preferredLocation).toBeUndefined();
    expect(profile.preferredSalary).toBeUndefined();
    expect(profile.skills).toEqual([]);
  });

  it("uses authenticated Telegram chat identity when creating a profile", async () => {
    const { service, repository, saved } = setup();
    repository.findById.mockImplementationOnce(async () => ({
      ok: false as const,
      error: Object.assign(new Error("missing"), { code: "NOT_FOUND" }),
    }) as never);
    await service.updateProfile(
      UpdateProfileRequestDtoSchema.parse({ userId: "telegram-user-2", skills: ["Node.js"] }),
      "-100-private-group",
    );
    expect((saved[0] as ReturnType<typeof existing>).telegramChatId).toBe("-100-private-group");
  });

  it("rejects invalid currencies, country codes and inverted salary ranges", () => {
    expect(UpdateProfileRequestDtoSchema.safeParse({
      userId: "u", preferredSalaryCurrency: "US", preferredLocationCountry: "USA",
    }).success).toBe(false);
    expect(UpdateProfileRequestDtoSchema.safeParse({
      userId: "u", preferredSalaryMin: 9_000, preferredSalaryMax: 3_000,
    }).success).toBe(false);
  });
});

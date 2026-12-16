import type { ILogger, IUserRepository, UserProfile } from "@job-search-bot/core";
import { createLocation, createUserProfile } from "@job-search-bot/core";
import type { UpdateProfileRequestDto, ProfileResponseDto } from "../dto/user-profile.dto.js";

export interface UserProfileServiceDependencies {
  readonly userRepository: IUserRepository;
  readonly logger: ILogger;
}

export class UserProfileService {
  constructor(private readonly deps: UserProfileServiceDependencies) {}

  async getProfile(userId: string): Promise<ProfileResponseDto | null> {
    const result = await this.deps.userRepository.findById(userId);
    if (result.ok) return this.toDto(result.value);
    if (result.error.code === "NOT_FOUND") return null;
    throw result.error;
  }

  async updateProfile(
    request: UpdateProfileRequestDto,
    telegramChatId?: string,
  ): Promise<ProfileResponseDto> {
    const found = await this.deps.userRepository.findById(request.userId);
    let existing: UserProfile | undefined;
    if (found.ok) existing = found.value;
    else if (found.error.code !== "NOT_FOUND") throw found.error;

    const country = request.preferredLocationCountry === null
      ? undefined
      : request.preferredLocationCountry ?? existing?.preferredLocation?.country;

    let preferredLocation = existing?.preferredLocation;
    if (request.preferredLocation === null) {
      preferredLocation = undefined;
    } else if (request.preferredLocation !== undefined) {
      if (!country) throw new Error("A two-letter country code is required when setting a preferred location.");
      preferredLocation = createLocation({
        city: request.preferredLocation,
        country,
        remote: request.preferredRemote ?? existing?.preferredRemote ?? false,
      });
    } else if (request.preferredLocationCountry !== undefined) {
      if (!request.preferredLocationCountry) {
        preferredLocation = undefined;
      } else if (existing?.preferredLocation) {
        preferredLocation = createLocation({
          ...existing.preferredLocation,
          country: request.preferredLocationCountry,
        });
      } else {
        throw new Error("Set a preferred city before setting its country.");
      }
    }

    let preferredSalary = existing?.preferredSalary;
    if (request.clearPreferredSalary) {
      preferredSalary = undefined;
    } else if (
      request.preferredSalaryMin !== undefined ||
      request.preferredSalaryMax !== undefined ||
      request.preferredSalaryCurrency !== undefined
    ) {
      const min = request.preferredSalaryMin === null
        ? undefined
        : request.preferredSalaryMin ?? existing?.preferredSalary?.min;
      const max = request.preferredSalaryMax === null
        ? undefined
        : request.preferredSalaryMax ?? existing?.preferredSalary?.max;
      if (min === undefined || max === undefined) {
        throw new Error("Both salary bounds are required when setting a new salary range.");
      }
      if (min > max) throw new Error("Minimum salary cannot exceed maximum salary.");
      preferredSalary = {
        min,
        max,
        currency: request.preferredSalaryCurrency ?? existing?.preferredSalary?.currency ?? "USD",
      };
    }

    const now = new Date().toISOString();
    const profile = createUserProfile({
      userId: request.userId,
      // Telegram identity comes from the authenticated update context, never
      // from an LLM or user-supplied profile field.
      telegramChatId: existing?.telegramChatId ?? telegramChatId ?? request.userId,
      skills: request.skills ?? existing?.skills ?? [],
      experience: request.experience === null
        ? undefined
        : request.experience ?? existing?.experience,
      preferredSalary,
      preferredLocation,
      preferredEmploymentType: existing?.preferredEmploymentType,
      preferredRemote: request.preferredRemote ?? existing?.preferredRemote ?? false,
      maxSearchDistance: existing?.maxSearchDistance ?? 50,
      visaSponsorship: request.visaSponsorship ?? existing?.visaSponsorship ?? false,
      language: existing?.language ?? "en",
      companyPriorities: existing?.companyPriorities ?? [],
      notificationEnabled: request.notificationEnabled ?? existing?.notificationEnabled ?? false,
      searchInterval: request.searchInterval ?? existing?.searchInterval ?? "manual",
      lastNotificationAt: existing?.lastNotificationAt,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    });

    const saved = await this.deps.userRepository.save(profile);
    if (!saved.ok) throw saved.error;
    this.deps.logger.info(
      { userId: request.userId, skillCount: profile.skills.length, hasLocation: Boolean(profile.preferredLocation) },
      "Candidate profile updated",
    );
    return this.toDto(saved.value);
  }

  private toDto(profile: UserProfile): ProfileResponseDto {
    return {
      userId: profile.userId,
      skills: profile.skills,
      experience: profile.experience,
      preferredSalary: profile.preferredSalary
        ? `${profile.preferredSalary.min} - ${profile.preferredSalary.max} ${profile.preferredSalary.currency}`
        : undefined,
      preferredLocation: profile.preferredLocation
        ? `${profile.preferredLocation.city}, ${profile.preferredLocation.country}`
        : undefined,
      preferredRemote: profile.preferredRemote,
      visaSponsorship: profile.visaSponsorship,
      notificationEnabled: profile.notificationEnabled,
      searchInterval: profile.searchInterval,
      createdAt: profile.createdAt,
      updatedAt: profile.updatedAt,
    };
  }
}

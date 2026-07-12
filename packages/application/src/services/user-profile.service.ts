import type { IUserRepository, ILogger } from "@job-search-bot/core";
import { createUserProfile } from "@job-search-bot/core";
import { UserProfileTool } from "@job-search-bot/tools";
import type { UpdateProfileRequestDto, ProfileResponseDto } from "../dto/user-profile.dto.js";
import { createLocation } from "@job-search-bot/core";

export interface UserProfileServiceDependencies {
  readonly userRepository: IUserRepository;
  readonly logger: ILogger;
}

export class UserProfileService {
  private readonly deps: UserProfileServiceDependencies;
  private readonly userProfileTool: UserProfileTool;

  constructor(deps: UserProfileServiceDependencies) {
    this.deps = deps;
    this.userProfileTool = new UserProfileTool({
      userRepository: deps.userRepository,
      logger: deps.logger,
    });
  }

  public async getProfile(userId: string): Promise<ProfileResponseDto | null> {
    this.deps.logger.info({ userId }, "UserProfileService.getProfile");

    const profile = await this.userProfileTool.getProfile(userId);
    if (!profile) return null;

    return {
      userId: profile.userId,
      skills: profile.skills,
      experience: profile.experience,
      preferredSalary: profile.preferredSalary
        ? `${profile.preferredSalary.min} - ${profile.preferredSalary.max} ${profile.preferredSalary.currency}`
        : undefined,
      preferredLocation: profile.preferredLocation?.city,
      preferredRemote: profile.preferredRemote,
      notificationEnabled: profile.notificationEnabled,
      searchInterval: profile.searchInterval,
      createdAt: profile.createdAt,
      updatedAt: profile.updatedAt,
    };
  }

  public async updateProfile(request: UpdateProfileRequestDto): Promise<ProfileResponseDto> {
    this.deps.logger.info({ userId: request.userId }, "UserProfileService.updateProfile");

    const existing = await this.userProfileTool.getProfile(request.userId);

    const preferredLocation = request.preferredLocation
      ? createLocation({ city: request.preferredLocation, country: "US", remote: existing?.preferredRemote ?? false })
      : undefined;

    const updatedProfile = createUserProfile({
      userId: request.userId,
      telegramChatId: existing?.telegramChatId ?? "",
      skills: request.skills ?? existing?.skills ?? [],
      experience: request.experience ?? existing?.experience,
      preferredSalary: request.preferredSalaryMin !== undefined
        ? {
            min: request.preferredSalaryMin,
            max: request.preferredSalaryMax ?? Infinity,
            currency: "USD",
          }
        : existing?.preferredSalary,
      preferredLocation: preferredLocation ?? existing?.preferredLocation,
      preferredRemote: request.preferredRemote ?? existing?.preferredRemote ?? false,
      maxSearchDistance: existing?.maxSearchDistance ?? 50,
      visaSponsorship: existing?.visaSponsorship ?? false,
      language: existing?.language ?? "en",
      companyPriorities: existing?.companyPriorities ?? [],
      notificationEnabled: request.notificationEnabled ?? existing?.notificationEnabled ?? false,
      searchInterval: request.searchInterval ?? existing?.searchInterval ?? "manual",
      createdAt: existing?.createdAt,
      updatedAt: undefined,
    });

    const saved = await this.userProfileTool.saveProfile(updatedProfile);

    return {
      userId: saved.userId,
      skills: saved.skills,
      experience: saved.experience,
      preferredSalary: saved.preferredSalary
        ? `${saved.preferredSalary.min} - ${saved.preferredSalary.max} ${saved.preferredSalary.currency}`
        : undefined,
      preferredLocation: saved.preferredLocation?.city,
      preferredRemote: saved.preferredRemote,
      notificationEnabled: saved.notificationEnabled,
      searchInterval: saved.searchInterval,
      createdAt: saved.createdAt,
      updatedAt: saved.updatedAt,
    };
  }
}

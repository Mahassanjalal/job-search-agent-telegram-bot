import type { IUserRepository, ILogger } from "@job-search-bot/core";
import type { UserProfile } from "@job-search-bot/core";

export interface UserProfileToolDependencies {
  readonly userRepository: IUserRepository;
  readonly logger: ILogger;
}

export class UserProfileTool {
  private readonly deps: UserProfileToolDependencies;

  constructor(deps: UserProfileToolDependencies) {
    this.deps = deps;
  }

  public async getProfile(userId: string): Promise<UserProfile | null> {
    this.deps.logger.info({ userId }, "UserProfileTool.getProfile: REQUEST");

    const result = await this.deps.userRepository.findById(userId);

    return result.match({
      ok: (profile) => {
        this.deps.logger.info({ userId, found: Boolean(profile), skills: profile?.skills.length ?? 0 }, "UserProfileTool.getProfile: RESPONSE");
        return profile;
      },
      err: (_error) => {
        this.deps.logger.warn({ userId }, "UserProfileTool.getProfile: not found (returning null)");
        return null;
      },
    });
  }

  public async saveProfile(profile: UserProfile): Promise<UserProfile> {
    this.deps.logger.info({ userId: profile.userId }, "UserProfileTool.saveProfile: REQUEST");

    const result = await this.deps.userRepository.save(profile);

    return result.match({
      ok: (saved) => {
        this.deps.logger.info({ userId: saved.userId }, "UserProfileTool.saveProfile: RESPONSE (saved)");
        return saved;
      },
      err: (error) => {
        this.deps.logger.error({ error: error.message, userId: profile.userId }, "UserProfileTool.saveProfile failed");
        throw error;
      },
    });
  }
}

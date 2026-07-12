import type { IUserRepository, IJobRepository, ICacheRepository, ILogger } from "@job-search-bot/core";

export interface NotificationServiceDependencies {
  readonly userRepository: IUserRepository;
  readonly jobRepository: IJobRepository;
  readonly cacheRepository: ICacheRepository;
  readonly logger: ILogger;
}

export class NotificationService {
  constructor(private readonly deps: NotificationServiceDependencies) {}

  async subscribe(userId: string, interval: "daily" | "weekly"): Promise<void> {
    const profileResult = await this.deps.userRepository.findById(userId);
    await profileResult.match({
      ok: async (profile) => {
        const updated = { ...profile, notificationEnabled: true, searchInterval: interval };
        await this.deps.userRepository.save(updated);
      },
      err: () => {
        throw new Error("Profile not found. Set up your profile first.");
      },
    });
  }

  async unsubscribe(userId: string): Promise<void> {
    const profileResult = await this.deps.userRepository.findById(userId);
    await profileResult.match({
      ok: async (profile) => {
        const updated = { ...profile, notificationEnabled: false, searchInterval: "manual" as const };
        await this.deps.userRepository.save(updated);
      },
      err: () => {},
    });
  }
}

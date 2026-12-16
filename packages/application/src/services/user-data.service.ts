import type { ILogger, IUserRepository, UserDataExport } from "@job-search-bot/core";

export class UserDataService {
  constructor(private readonly deps: { userRepository: IUserRepository; logger: ILogger }) {}

  async exportUserData(userId: string): Promise<UserDataExport> {
    const result = await this.deps.userRepository.exportData(userId);
    if (!result.ok) throw result.error;
    this.deps.logger.info({ userId }, "User requested personal data export");
    return result.value;
  }

  async deleteUserData(userId: string): Promise<void> {
    const result = await this.deps.userRepository.delete(userId);
    if (!result.ok) throw result.error;
    this.deps.logger.info({ userId }, "User personal data deleted");
  }
}

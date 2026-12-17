import type { Result } from "../types/result.js";
import type { UserProfile } from "../domain/user-profile.js";
import type { DatabaseError } from "../errors/infrastructure-error.js";

export interface UserDataExport {
  readonly exportedAt: string;
  readonly profile: UserProfile | null;
  readonly savedSearches: readonly unknown[];
  readonly conversations: readonly unknown[];
  readonly usageMetrics: readonly unknown[];
  readonly searchHistory: readonly unknown[];
  readonly notifications: readonly unknown[];
}

export interface IUserRepository {
  findById(userId: string): Promise<Result<UserProfile, DatabaseError>>;
  findByTelegramChatId(chatId: string): Promise<Result<UserProfile, DatabaseError>>;
  findSubscribed(): Promise<Result<readonly UserProfile[], DatabaseError>>;
  save(profile: UserProfile): Promise<Result<UserProfile, DatabaseError>>;
  exportData(userId: string): Promise<Result<UserDataExport, DatabaseError>>;
  /** Deletes user-owned data in one transaction; shared job listings are retained. */
  delete(userId: string): Promise<Result<void, DatabaseError>>;
}

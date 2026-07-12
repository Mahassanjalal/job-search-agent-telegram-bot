import { ok, fail, DatabaseError } from "@job-search-bot/core";
import type { IUserRepository, UserProfile, ILogger, Result } from "@job-search-bot/core";
import { getPrismaClient } from "../prisma/prisma.client.js";

export interface PrismaUserRepositoryDependencies {
  readonly logger: ILogger;
}

export class PrismaUserRepository implements IUserRepository {
  private readonly prisma = getPrismaClient();

  constructor(_deps: PrismaUserRepositoryDependencies) {}

  public async findById(userId: string): Promise<Result<UserProfile, DatabaseError>> {
    try {
      const record = await this.prisma.user.findUnique({ where: { id: userId } });
      if (!record) {
        return fail(new DatabaseError("NOT_FOUND", `User not found: ${userId}`, { userId }));
      }
      return ok(this.mapToProfile(record));
    } catch (error) {
      return fail(new DatabaseError("QUERY_ERROR", "Failed to find user", { userId }, true));
    }
  }

  public async findByTelegramChatId(chatId: string): Promise<Result<UserProfile, DatabaseError>> {
    try {
      const record = await this.prisma.user.findUnique({ where: { telegramChatId: chatId } });
      if (!record) {
        return fail(new DatabaseError("NOT_FOUND", `User not found for chat: ${chatId}`, { chatId }));
      }
      return ok(this.mapToProfile(record));
    } catch (error) {
      return fail(new DatabaseError("QUERY_ERROR", "Failed to find user by chat", { chatId }, true));
    }
  }

  public async save(profile: UserProfile): Promise<Result<UserProfile, DatabaseError>> {
    try {
      await this.prisma.$executeRawUnsafe(
        `INSERT OR REPLACE INTO users (id, telegram_chat_id, skills, experience, preferred_remote, max_search_distance, visa_sponsorship, language, company_priorities, notification_enabled, search_interval, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
        profile.userId,
        profile.telegramChatId,
        JSON.stringify(profile.skills),
        profile.experience ?? null,
        profile.preferredRemote ? 1 : 0,
        profile.maxSearchDistance,
        profile.visaSponsorship ? 1 : 0,
        profile.language,
        JSON.stringify(profile.companyPriorities),
        profile.notificationEnabled ? 1 : 0,
        profile.searchInterval,
        profile.createdAt,
      );
      return ok(profile);
    } catch (error) {
      return fail(
        new DatabaseError("SAVE_ERROR", `Failed to save user: ${profile.userId}`, { userId: profile.userId }, true),
      );
    }
  }

  public async delete(userId: string): Promise<Result<void, DatabaseError>> {
    try {
      await this.prisma.user.delete({ where: { id: userId } });
      return ok(undefined);
    } catch (error) {
      return fail(new DatabaseError("DELETE_ERROR", `Failed to delete user: ${userId}`, { userId }));
    }
  }

  private mapToProfile(record: Record<string, unknown>): UserProfile {
    return {
      userId: record.id as string,
      telegramChatId: record.telegramChatId as string,
      skills: JSON.parse(record.skills as string) as string[],
      experience: (record.experience as string | null) ?? undefined,
      preferredRemote: (record.preferredRemote as number) === 1,
      maxSearchDistance: record.maxSearchDist as number,
      visaSponsorship: (record.visaSponsorship as number) === 1,
      language: record.language as string,
      companyPriorities: JSON.parse(record.companyPriorities as string) as string[],
      notificationEnabled: (record.notifEnabled as number) === 1,
      searchInterval: (record.searchInterval as string) as "daily" | "weekly" | "manual",
      createdAt: (record.createdAt as Date).toISOString(),
      updatedAt: (record.updatedAt as Date).toISOString(),
    };
  }
}

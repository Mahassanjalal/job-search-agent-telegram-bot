import { ok, fail, DatabaseError, UserProfileSchema } from "@job-search-bot/core";
import type { IUserRepository, UserProfile, UserDataExport, ILogger, Result } from "@job-search-bot/core";
import { getPrismaClient } from "../prisma/prisma.client.js";

export interface PrismaUserRepositoryDependencies {
  readonly logger: ILogger;
}

export class PrismaUserRepository implements IUserRepository {
  private readonly prisma = getPrismaClient();

  constructor(private readonly deps: PrismaUserRepositoryDependencies) {}

  async findById(id: string): Promise<Result<UserProfile, DatabaseError>> {
    try {
      const row = await this.prisma.user.findUnique({ where: { id } });
      return row
        ? ok(this.map(row as unknown as Record<string, unknown>))
        : fail(new DatabaseError("NOT_FOUND", "User not found", { id }));
    } catch (error) {
      this.deps.logger.error({ error: error instanceof Error ? error.message : String(error) }, "User lookup failed");
      return fail(new DatabaseError("QUERY_ERROR", "Failed to find user", { id }, true));
    }
  }

  async findByTelegramChatId(chatId: string): Promise<Result<UserProfile, DatabaseError>> {
    try {
      const row = await this.prisma.user.findUnique({ where: { telegramChatId: chatId } });
      return row
        ? ok(this.map(row as unknown as Record<string, unknown>))
        : fail(new DatabaseError("NOT_FOUND", "User not found for chat", { chatId }));
    } catch {
      return fail(new DatabaseError("QUERY_ERROR", "Failed to find user by chat", { chatId }, true));
    }
  }

  async findSubscribed(): Promise<Result<readonly UserProfile[], DatabaseError>> {
    try {
      const rows = await this.prisma.user.findMany({
        where: { notifEnabled: true, searchInterval: { in: ["daily", "weekly"] } },
      });
      return ok(rows.map((row) => this.map(row as unknown as Record<string, unknown>)));
    } catch (error) {
      this.deps.logger.error({ error: error instanceof Error ? error.message : String(error) }, "Subscribed-user query failed");
      return fail(new DatabaseError("QUERY_ERROR", "Failed to list subscribers", {}, true));
    }
  }

  async save(profile: UserProfile): Promise<Result<UserProfile, DatabaseError>> {
    try {
      const data = {
        telegramChatId: profile.telegramChatId,
        skills: JSON.stringify(profile.skills),
        experience: profile.experience ?? null,
        preferredSalary: profile.preferredSalary ? JSON.stringify(profile.preferredSalary) : null,
        preferredLocation: profile.preferredLocation ? JSON.stringify(profile.preferredLocation) : null,
        preferredEmploymentType: profile.preferredEmploymentType ?? null,
        preferredRemote: profile.preferredRemote,
        maxSearchDist: profile.maxSearchDistance,
        visaSponsorship: profile.visaSponsorship,
        language: profile.language,
        companyPriorities: JSON.stringify(profile.companyPriorities),
        notifEnabled: profile.notificationEnabled,
        searchInterval: profile.searchInterval,
        lastNotificationAt: profile.lastNotificationAt ? new Date(profile.lastNotificationAt) : null,
        updatedAt: new Date(profile.updatedAt),
      };
      await this.prisma.user.upsert({
        where: { id: profile.userId },
        create: {
          id: profile.userId,
          ...data,
          createdAt: new Date(profile.createdAt),
        },
        update: data,
      });
      return ok(profile);
    } catch (error) {
      this.deps.logger.error({ userId: profile.userId, error: error instanceof Error ? error.message : String(error) }, "User save failed");
      return fail(new DatabaseError("SAVE_ERROR", "Failed to save user profile", { userId: profile.userId }, true));
    }
  }

  async exportData(userId: string): Promise<Result<UserDataExport, DatabaseError>> {
    try {
      const [user, savedSearches, conversations, usageMetrics, searchHistory, notifications] =
        await this.prisma.$transaction([
          this.prisma.user.findUnique({ where: { id: userId } }),
          this.prisma.savedSearch.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
          this.prisma.conversationSession.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
          this.prisma.usageMetric.findMany({ where: { userId }, orderBy: { date: "asc" } }),
          this.prisma.searchHistory.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
          this.prisma.notificationOutbox.findMany({
            where: { userId },
            orderBy: { createdAt: "asc" },
            select: {
              id: true, idempotencyKey: true, chatId: true, message: true, status: true,
              attempts: true, availableAt: true, lastError: true, sentAt: true, createdAt: true, updatedAt: true,
            },
          }),
        ]);
      return ok({
        exportedAt: new Date().toISOString(),
        profile: user ? this.map(user as unknown as Record<string, unknown>) : null,
        savedSearches,
        conversations,
        usageMetrics,
        searchHistory,
        notifications,
      });
    } catch (error) {
      this.deps.logger.error({ userId, error: error instanceof Error ? error.message : String(error) }, "User data export failed");
      return fail(new DatabaseError("EXPORT_ERROR", "Could not export user data", { userId }, true));
    }
  }

  async delete(userId: string): Promise<Result<void, DatabaseError>> {
    try {
      await this.prisma.$transaction([
        this.prisma.notificationOutbox.deleteMany({ where: { userId } }),
        this.prisma.searchHistory.deleteMany({ where: { userId } }),
        this.prisma.conversationSession.deleteMany({ where: { userId } }),
        this.prisma.savedSearch.deleteMany({ where: { userId } }),
        this.prisma.usageMetric.deleteMany({ where: { userId } }),
        this.prisma.user.deleteMany({ where: { id: userId } }),
      ]);
      return ok(undefined);
    } catch (error) {
      this.deps.logger.error({ userId, error: error instanceof Error ? error.message : String(error) }, "User data deletion failed");
      return fail(new DatabaseError("DELETE_ERROR", "Could not delete user data", { userId }, true));
    }
  }

  private map(row: Record<string, unknown>): UserProfile {
    const value = (camel: string, snake: string): unknown => row[camel] ?? row[snake];
    const salary = value("preferredSalary", "preferred_salary");
    const location = value("preferredLocation", "preferred_location");
    const last = value("lastNotificationAt", "last_notification_at");
    const skills = row.skills;
    const priorities = value("companyPriorities", "company_priorities");
    return UserProfileSchema.parse({
      userId: row.id,
      telegramChatId: value("telegramChatId", "telegram_chat_id"),
      skills: typeof skills === "string" ? JSON.parse(skills) : skills ?? [],
      experience: row.experience ?? undefined,
      preferredSalary: typeof salary === "string" ? JSON.parse(salary) : salary ?? undefined,
      preferredLocation: typeof location === "string" ? JSON.parse(location) : location ?? undefined,
      preferredEmploymentType: value("preferredEmploymentType", "preferred_employment_type") ?? undefined,
      preferredRemote: value("preferredRemote", "preferred_remote") === true || value("preferredRemote", "preferred_remote") === 1,
      maxSearchDistance: value("maxSearchDist", "max_search_distance") ?? 50,
      visaSponsorship: value("visaSponsorship", "visa_sponsorship") === true || value("visaSponsorship", "visa_sponsorship") === 1,
      language: row.language ?? "en",
      companyPriorities: typeof priorities === "string" ? JSON.parse(priorities) : priorities ?? [],
      notificationEnabled: value("notifEnabled", "notification_enabled") === true || value("notifEnabled", "notification_enabled") === 1,
      searchInterval: value("searchInterval", "search_interval") ?? "manual",
      lastNotificationAt: last ? new Date(last as string | Date).toISOString() : undefined,
      createdAt: new Date(value("createdAt", "created_at") as string | Date).toISOString(),
      updatedAt: new Date(value("updatedAt", "updated_at") as string | Date).toISOString(),
    });
  }
}

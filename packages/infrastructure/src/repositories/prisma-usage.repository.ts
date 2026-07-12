import { ok, fail, DatabaseError, UsageMetricSchema } from "@job-search-bot/core";
import type { IUsageRepository, UsageMetric, ILogger, Result } from "@job-search-bot/core";
import { getPrismaClient } from "../prisma/prisma.client.js";
import { randomUUID } from "node:crypto";

export class PrismaUsageRepository implements IUsageRepository {
  private readonly prisma = getPrismaClient();

  constructor(_logger: ILogger) {}

  async incrementSearches(userId: string): Promise<Result<UsageMetric, DatabaseError>> {
    try {
      const today = new Date().toISOString().slice(0, 10);

      // Insert the row if it doesn't exist yet
      await this.prisma.$executeRawUnsafe(
        `INSERT OR IGNORE INTO usage_metrics (id, user_id, date, searches, created_at)
         VALUES (?, ?, ?, 0, datetime('now'))`,
        randomUUID(), userId, today,
      );
      // Increment the counter
      await this.prisma.$executeRawUnsafe(
        `UPDATE usage_metrics SET searches = searches + 1 WHERE user_id = ? AND date = ?`,
        userId, today,
      );

      const rows = await this.prisma.$queryRawUnsafe<Record<string, unknown>[]>(
        "SELECT id, user_id, date, searches, created_at FROM usage_metrics WHERE user_id = ? AND date = ?",
        userId, today,
      );
      return ok(this.mapRow(rows[0]!));
    } catch (e) {
      return fail(new DatabaseError("SAVE", "Failed to increment usage", { userId }, true));
    }
  }

  async getToday(userId: string): Promise<Result<UsageMetric | null, DatabaseError>> {
    try {
      const today = new Date().toISOString().slice(0, 10);
      const rows = await this.prisma.$queryRawUnsafe<Record<string, unknown>[]>(
        "SELECT id, user_id, date, searches, created_at FROM usage_metrics WHERE user_id = ? AND date = ?",
        userId, today,
      );
      if (!rows[0]) return ok(null);
      return ok(this.mapRow(rows[0]));
    } catch (e) {
      return fail(new DatabaseError("QUERY", "Failed to get today's usage", { userId }, true));
    }
  }

  async getUsageSince(userId: string, sinceDate: string): Promise<Result<number, DatabaseError>> {
    try {
      const rows = await this.prisma.$queryRawUnsafe<[{ "total": number }]>(
        "SELECT COALESCE(SUM(searches), 0) as total FROM usage_metrics WHERE user_id = ? AND date >= ?",
        userId, sinceDate,
      );
      return ok(Number(rows[0]!.total));
    } catch (e) {
      return fail(new DatabaseError("QUERY", "Failed to get usage stats", { userId }, true));
    }
  }

  private mapRow(r: Record<string, unknown>): UsageMetric {
    return UsageMetricSchema.parse({
      id: r.id,
      userId: r.user_id,
      date: r.date,
      searches: r.searches,
      createdAt: new Date(r.created_at as string).toISOString(),
    });
  }
}

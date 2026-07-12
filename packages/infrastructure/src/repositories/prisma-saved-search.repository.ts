import { ok, fail, DatabaseError, SavedSearchSchema } from "@job-search-bot/core";
import type { ISavedSearchRepository, SavedSearch, ILogger, Result } from "@job-search-bot/core";
import { getPrismaClient } from "../prisma/prisma.client.js";

export class PrismaSavedSearchRepository implements ISavedSearchRepository {
  private readonly prisma = getPrismaClient();

  constructor(_logger: ILogger) {}

  async findByUserId(userId: string): Promise<Result<SavedSearch[], DatabaseError>> {
    try {
      const records = await this.prisma.$queryRawUnsafe<Record<string, unknown>[]>(
        "SELECT id, user_id, name, query, skills, location, remote, chat_id, created_at FROM saved_searches WHERE user_id = ? ORDER BY created_at DESC",
        userId,
      );
      return ok(records.map((r) => this.mapRow(r)));
    } catch (e) {
      return fail(new DatabaseError("QUERY", "Failed to list saved searches", { userId }, true));
    }
  }

  async findById(id: string): Promise<Result<SavedSearch, DatabaseError>> {
    try {
      const rows = await this.prisma.$queryRawUnsafe<Record<string, unknown>[]>(
        "SELECT id, user_id, name, query, skills, location, remote, chat_id, created_at FROM saved_searches WHERE id = ?",
        id,
      );
      if (!rows[0]) return fail(new DatabaseError("NOT_FOUND", "Saved search not found", { id }));
      return ok(this.mapRow(rows[0]));
    } catch (e) {
      return fail(new DatabaseError("QUERY", "Failed to find saved search", { id }, true));
    }
  }

  async save(search: SavedSearch): Promise<Result<SavedSearch, DatabaseError>> {
    try {
      await this.prisma.$executeRawUnsafe(
        `INSERT OR REPLACE INTO saved_searches (id, user_id, name, query, skills, location, remote, chat_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        search.id, search.userId, search.name, search.query ?? null,
        JSON.stringify(search.skills), search.location ?? null,
        search.remote ?? null, search.chatId ?? null, search.createdAt,
      );
      return ok(search);
    } catch (e) {
      return fail(new DatabaseError("SAVE", "Failed to save search", { userId: search.userId }, true));
    }
  }

  async delete(id: string): Promise<Result<void, DatabaseError>> {
    try {
      await this.prisma.$executeRawUnsafe("DELETE FROM saved_searches WHERE id = ?", id);
      return ok(undefined);
    } catch (e) {
      return fail(new DatabaseError("DELETE", "Failed to delete saved search", { id }));
    }
  }

  private mapRow(r: Record<string, unknown>): SavedSearch {
    return SavedSearchSchema.parse({
      id: r.id,
      userId: r.user_id,
      name: r.name,
      query: r.query ?? undefined,
      skills: r.skills ? JSON.parse(r.skills as string) : [],
      location: r.location ?? undefined,
      remote: r.remote === 1 ? true : r.remote === 0 ? false : undefined,
      chatId: r.chat_id ?? undefined,
      createdAt: new Date(r.created_at as string).toISOString(),
    });
  }
}

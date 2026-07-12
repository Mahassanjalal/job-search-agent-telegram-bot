import { ok, fail, DatabaseError, ConversationSessionSchema } from "@job-search-bot/core";
import type { IConversationRepository, ConversationSession, ILogger, Result } from "@job-search-bot/core";
import { getPrismaClient } from "../prisma/prisma.client.js";

export class PrismaConversationRepository implements IConversationRepository {
  private readonly prisma = getPrismaClient();

  constructor(_logger: ILogger) {}

  async findByUserAndChat(userId: string, chatId: string): Promise<Result<ConversationSession | null, DatabaseError>> {
    try {
      const rows = await this.prisma.$queryRawUnsafe<Record<string, unknown>[]>(
        `SELECT id, user_id, chat_id, context, last_message_at, turn_count, created_at
         FROM conversation_sessions WHERE user_id = ? AND chat_id = ? ORDER BY last_message_at DESC LIMIT 1`,
        userId, chatId,
      );
      if (!rows[0]) return ok(null);
      return ok(this.mapRow(rows[0]));
    } catch (e) {
      return fail(new DatabaseError("QUERY", "Failed to find conversation", { userId, chatId }, true));
    }
  }

  async save(session: ConversationSession): Promise<Result<ConversationSession, DatabaseError>> {
    try {
      await this.prisma.$executeRawUnsafe(
        `INSERT OR REPLACE INTO conversation_sessions (id, user_id, chat_id, context, last_message_at, turn_count, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        session.id, session.userId, session.chatId,
        JSON.stringify(session.context), session.lastMessageAt,
        session.turnCount, session.createdAt,
      );
      return ok(session);
    } catch (e) {
      return fail(new DatabaseError("SAVE", "Failed to save conversation", { userId: session.userId }, true));
    }
  }

  async deleteOlderThan(threshold: string): Promise<Result<number, DatabaseError>> {
    try {
      const result = await this.prisma.$executeRawUnsafe(
        "DELETE FROM conversation_sessions WHERE last_message_at < ?",
        threshold,
      );
      return ok(result);
    } catch (e) {
      return fail(new DatabaseError("DELETE", "Failed to cleanup old conversations", {}));
    }
  }

  private mapRow(r: Record<string, unknown>): ConversationSession {
    return ConversationSessionSchema.parse({
      id: r.id,
      userId: r.user_id,
      chatId: r.chat_id,
      context: JSON.parse(r.context as string ?? "{}"),
      lastMessageAt: new Date(r.last_message_at as string).toISOString(),
      turnCount: r.turn_count,
      createdAt: new Date(r.created_at as string).toISOString(),
    });
  }
}

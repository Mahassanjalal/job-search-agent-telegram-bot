import type { Result } from "../types/result.js";
import type { ConversationSession } from "../domain/conversation-session.js";
import type { DatabaseError } from "../errors/infrastructure-error.js";

export interface IConversationRepository {
  findByUserAndChat(userId: string, chatId: string): Promise<Result<ConversationSession | null, DatabaseError>>;
  save(session: ConversationSession): Promise<Result<ConversationSession, DatabaseError>>;
  deleteOlderThan(threshold: string): Promise<Result<number, DatabaseError>>;
}

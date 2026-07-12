import type { IConversationRepository, ILogger, ConversationSession } from "@job-search-bot/core";
import { createConversationSession } from "@job-search-bot/core";

export interface ConversationServiceDependencies {
  readonly conversationRepository: IConversationRepository;
  readonly logger: ILogger;
}

export class ConversationService {
  constructor(private readonly deps: ConversationServiceDependencies) {}

  async getOrCreate(userId: string, chatId: string): Promise<ConversationSession> {
    const result = await this.deps.conversationRepository.findByUserAndChat(userId, chatId);
    return result.match({
      ok: (session) => {
        if (session) return session;
        return createConversationSession({ userId, chatId, context: {} });
      },
      err: () => createConversationSession({ userId, chatId, context: {} }),
    });
  }

  async updateContext(session: ConversationSession, key: string, value: unknown): Promise<ConversationSession> {
    const updated: ConversationSession = {
      ...session,
      context: { ...session.context, [key]: value },
      lastMessageAt: new Date().toISOString(),
      turnCount: session.turnCount + 1,
    };
    await this.deps.conversationRepository.save(updated);
    return updated;
  }

  async cleanupOldSessions(): Promise<void> {
    const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    await this.deps.conversationRepository.deleteOlderThan(cutoff);
  }
}

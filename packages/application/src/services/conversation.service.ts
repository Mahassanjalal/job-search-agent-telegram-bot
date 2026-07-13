import type { IConversationRepository, ILogger, ConversationSession } from "@job-search-bot/core";
import { createConversationSession } from "@job-search-bot/core";
import type { JobEntryDto } from "../dto/job-search.dto.js";

export interface ConversationServiceDependencies {
  readonly conversationRepository: IConversationRepository;
  readonly logger: ILogger;
}

/** Cached result set for a user's most recent search, used for pagination. */
export interface LastSearchState {
  readonly userId: string;
  readonly chatId: string;
  readonly query: string;
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly jobs: readonly JobEntryDto[];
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

  /** Persist the latest search so inline Prev/Next buttons can paginate without re-querying. */
  async storeSearchState(userId: string, chatId: string, state: LastSearchState): Promise<void> {
    const session = await this.getOrCreate(userId, chatId);
    await this.updateContext(session, "lastSearch", state);
  }

  /** Read the cached search state, or null if none / expired. */
  async getSearchState(userId: string, chatId: string): Promise<LastSearchState | null> {
    const result = await this.deps.conversationRepository.findByUserAndChat(userId, chatId);
    return result.match({
      ok: (session) => {
        const stored = session?.context.lastSearch;
        return stored ? (stored as unknown as LastSearchState) : null;
      },
      err: () => null,
    });
  }
}

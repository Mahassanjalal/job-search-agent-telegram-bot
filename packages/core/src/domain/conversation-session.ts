import { z } from "zod";

function generateId(): string {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export const ConversationSessionSchema = z.object({
  id: z.string().min(1),
  userId: z.string().min(1),
  chatId: z.string().min(1),
  context: z.record(z.string(), z.unknown()).default({}),
  lastMessageAt: z.string().datetime(),
  turnCount: z.number().int().nonnegative().default(0),
  createdAt: z.string().datetime(),
});

export type ConversationSession = z.infer<typeof ConversationSessionSchema>;

export function createConversationSession(
  data: Omit<ConversationSession, "id" | "createdAt" | "turnCount" | "lastMessageAt"> & {
    id?: string;
    createdAt?: string;
  },
): ConversationSession {
  const now = new Date().toISOString();
  return ConversationSessionSchema.parse({
    ...data,
    id: data.id ?? generateId(),
    createdAt: data.createdAt ?? now,
    lastMessageAt: now,
    turnCount: 0,
  });
}

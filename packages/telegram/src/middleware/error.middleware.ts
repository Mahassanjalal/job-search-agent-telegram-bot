import type { Context } from "grammy";
import type { ILogger } from "@job-search-bot/core";

export function createErrorHandler(logger: ILogger) {
  return async (err: unknown, ctx: Context): Promise<void> => {
    const userId = ctx.from?.id?.toString();
    const error = err instanceof Error ? err : new Error(String(err));
    logger.error(
      {
        error: error.message,
        stack: error.stack,
        userId,
        chatId: ctx.chat?.id,
      },
      "Telegram bot error",
    );

    try {
      await ctx.reply("Sorry, something went wrong. Please try again.");
    } catch {
      logger.error({}, "Failed to send error message to user");
    }
  };
}

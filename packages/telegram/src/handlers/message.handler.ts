import type { Context } from "grammy";
import type { ILogger } from "@job-search-bot/core";
import type { WorkflowService } from "@job-search-bot/application";
import { escapeMarkdownV2, formatJobSearchResults, formatProfileResponse } from "../formatting/markdown.formatter.js";

export interface MessageHandlerDependencies {
  readonly workflowService: WorkflowService;
  readonly logger: ILogger;
}

export class MessageHandler {
  constructor(private readonly deps: MessageHandlerDependencies) {}

  async handleMessage(ctx: Context): Promise<void> {
    const messageText = ctx.message?.text;
    if (!messageText) return;

    const userId = ctx.from?.id.toString();
    const chatId = ctx.chat?.id.toString();
    if (!userId || !chatId) return;

    this.deps.logger.info({ userId, chatId, message: messageText }, "MessageHandler.handleMessage: RECEIVED");

    await ctx.replyWithChatAction("typing");

    try {
      const result = await this.deps.workflowService.handleUserMessage(userId, chatId, messageText);

      switch (result.type) {
        case "job_search": {
          const formatted = formatJobSearchResults(result.data);
          this.deps.logger.info(
            { userId, chatId, jobsReturned: result.data.jobs.length, messages: formatted.messages.length },
            "MessageHandler.handleMessage: SENDING job_search response",
          );
          for (const msg of formatted.messages) {
            await ctx.reply(msg.text, { parse_mode: msg.parseMode });
          }
          if (result.data.jobs.length > 0) {
            await ctx.reply(
              "💡 *Tip:* Say `Save this search as <name>` to save for later",
              { parse_mode: "MarkdownV2" },
            );
          } else if ((result.data as { _ingestionFailed?: boolean })._ingestionFailed) {
            // All job sources failed to respond (network/scrape blocked). Be
            // honest instead of leaving the user with a silent empty list.
            await ctx.reply(
              escapeMarkdownV2(
                "I couldn't reach any job sources just now (they may be blocked or rate-limited in this environment). Please try again later, or check the bot logs for details.",
              ),
              { parse_mode: "MarkdownV2" },
            );
          }
          break;
        }
        case "profile": {
          const formatted = formatProfileResponse(result.data);
          this.deps.logger.info({ userId, chatId }, "MessageHandler.handleMessage: SENDING profile response");
          await ctx.reply(formatted.text, { parse_mode: formatted.parseMode });
          break;
        }
        case "help":
        case "error": {
          this.deps.logger.info({ userId, chatId, type: result.type, code: "code" in result ? result.code : undefined }, "MessageHandler.handleMessage: SENDING help/error response");
          await ctx.reply(escapeMarkdownV2(result.message), { parse_mode: "MarkdownV2" });
          break;
        }
        /* istanbul ignore next */
        default:
          break;
      }
    } catch (error) {
      this.deps.logger.error({ error, userId }, "MessageHandler.handleMessage error");
      await ctx.reply("An unexpected error occurred. Please try again.");
    }
  }

  async handleCallbackQuery(ctx: Context): Promise<void> {
    const data = ctx.callbackQuery?.data;
    if (!data) return;

    const userId = ctx.from?.id.toString();
    const chatId = ctx.chat?.id.toString();
    if (!userId || !chatId) return;

    await ctx.answerCallbackQuery();
    this.deps.logger.info({ userId, callbackData: data }, "Callback query");

    try {
      if (data === "cmd_search") {
        await ctx.reply("Send me a search like: *Find me React jobs in Dubai*", { parse_mode: "MarkdownV2" });
        return;
      }

      if (data === "cmd_subscribe") {
        const { InlineKeyboard } = await import("grammy");
        const keyboard = new InlineKeyboard()
          .text("📅 Daily", "sub:daily")
          .text("📆 Weekly", "sub:weekly");
        await ctx.reply("Choose notification frequency:", { reply_markup: keyboard });
        return;
      }

      if (data.startsWith("sub:")) {
        const interval = data.slice(4) as "daily" | "weekly";
        try {
          await this.deps.workflowService.notificationService.subscribe(userId, interval);
          await ctx.reply(`✅ Subscribed to ${interval} job alerts`);
        } catch (e) {
          await ctx.reply(escapeMarkdownV2(e instanceof Error ? e.message : "Failed to subscribe"));
        }
        return;
      }

      if (data.startsWith("run_saved:")) {
        const searchId = data.slice(10);
        await ctx.reply("⏳ Running saved search...");

        const searches = await this.deps.workflowService.savedSearchService.list(userId);
        const saved = searches.find((s) => s.id === searchId);
        if (!saved) { await ctx.reply("Saved search not found."); return; }

        const result = await this.deps.workflowService.handleUserMessage(
          userId, chatId, `Find ${saved.query ?? saved.skills.join(" ")} jobs`,
        );
        if (result.type === "job_search") {
          const formatted = formatJobSearchResults(result.data);
          for (const m of formatted.messages) {
            await ctx.reply(m.text, { parse_mode: m.parseMode });
          }
        }
        return;
      }
    } catch (error) {
      this.deps.logger.error({ error, callbackData: data }, "Callback error");
      await ctx.reply("Something went wrong.");
    }
  }
}

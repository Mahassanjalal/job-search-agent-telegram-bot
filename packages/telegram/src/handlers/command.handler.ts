import { InlineKeyboard } from "grammy";
import type { Context } from "grammy";
import type { ILogger } from "@job-search-bot/core";
import type { WorkflowService } from "@job-search-bot/application";
import { escapeMarkdownV2, formatProfileResponse, formatStatusResponse } from "../formatting/markdown.formatter.js";

export interface CommandHandlerDependencies {
  readonly workflowService: WorkflowService;
  readonly logger: ILogger;
}

export class CommandHandler {
  constructor(private readonly deps: CommandHandlerDependencies) {}

  async handleStart(ctx: Context): Promise<void> {
    const firstName = ctx.from?.first_name ?? "there";
    const keyboard = new InlineKeyboard()
      .text("🔍 Search Jobs", "cmd_search")
      .text("👤 My Profile", "cmd_profile")
      .row()
      .text("📌 Saved Searches", "cmd_saved")
      .text("🔔 Subscribe", "cmd_subscribe");

    const msg = [
      `*Welcome, ${escapeMarkdownV2(firstName)}*\\! 🤖`,
      "",
      "I'm your *Job Search Assistant* for the GCC region\\.",
      "I search LinkedIn, Indeed, Bayt\\.com, and more\\.",
      "",
      "*Try:* `Find me React jobs in Dubai`",
      "*Or:* `Remote DevOps positions in Saudi`",
      "",
      `Use /help for all commands\\.`,
    ].join("\n");

    await ctx.reply(msg, { parse_mode: "MarkdownV2", reply_markup: keyboard });
  }

  async handleHelp(ctx: Context): Promise<void> {
    const text = [
      "*🤖 Job Search Bot \\- Commands*",
      "",
      "*/start* — Show welcome screen",
      "*/help* — Show this help",
      "*/profile* — View your profile",
      "*/saved* — List saved searches",
      "*/subscribe* — Get daily/weekly alerts",
      "*/unsubscribe* — Stop alerts",
      "*/status* — Bot health & stats",
      "",
      "*Natural language examples:*",
      '• `Find me React jobs in Dubai`',
      '• `Senior DevOps remote Saudi`',
      '• `Data science roles paying 200k AED`',
      "",
      "_Powered by Google Gemini \\+ SerpAPI_",
    ].join("\n");

    await ctx.reply(text, { parse_mode: "MarkdownV2" });
  }

  async handleProfile(ctx: Context): Promise<void> {
    const userId = ctx.from?.id.toString();
    if (!userId) return;

    await ctx.reply("Fetching your profile...");

    const result = await this.deps.workflowService.handleUserMessage(
      userId, String(ctx.chat?.id ?? userId), "Show my profile",
    );

    if (result.type === "profile") {
      const formatted = formatProfileResponse(result.data);
      await ctx.reply(formatted.text, { parse_mode: formatted.parseMode });
    } else {
      await ctx.reply(
        "You don't have a profile yet. Tell me your skills and I'll create one!\n\nExample: \"I know TypeScript, Go, and React\"",
      );
    }
  }

  async handleSaved(ctx: Context): Promise<void> {
    const userId = ctx.from?.id.toString();
    if (!userId) return;

    const searches = await this.deps.workflowService.savedSearchService.list(userId);

    if (searches.length === 0) {
      await ctx.reply("You have no saved searches. Run a search and say \"Save this search as <name>\".");
      return;
    }

    const keyboard = InlineKeyboard.from(
      searches.map((s) => [{ text: `🔍 ${s.name}`, callback_data: `run_saved:${s.id}` }]),
    );

    await ctx.reply("*📌 Saved Searches*\nTap to run:", {
      parse_mode: "MarkdownV2",
      reply_markup: keyboard,
    });
  }

  async handleSubscribe(ctx: Context): Promise<void> {
    const userId = ctx.from?.id.toString();
    if (!userId) return;

    const keyboard = new InlineKeyboard()
      .text("📅 Daily", "sub:daily")
      .text("📆 Weekly", "sub:weekly");

    await ctx.reply("Choose notification frequency:", { reply_markup: keyboard });
  }

  async handleUnsubscribe(ctx: Context): Promise<void> {
    const userId = ctx.from?.id.toString();
    if (!userId) return;

    try {
      await this.deps.workflowService.notificationService.unsubscribe(userId);
      await ctx.reply("✅ Unsubscribed from job alerts.");
    } catch {
      await ctx.reply("You're not subscribed.");
    }
  }

  async handleStatus(ctx: Context): Promise<void> {
    const userId = ctx.from?.id.toString();
    if (!userId) return;

    const status = await this.deps.workflowService.handleStatus(userId);
    if (status.type === "status") {
      const formatted = formatStatusResponse(status);
      await ctx.reply(formatted.text, { parse_mode: formatted.parseMode });
    }
  }
}

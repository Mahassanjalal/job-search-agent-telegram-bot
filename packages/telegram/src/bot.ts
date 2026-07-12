import { Bot } from "grammy";
import type { ILogger } from "@job-search-bot/core";
import type { WorkflowService } from "@job-search-bot/application";
import { getEnv } from "@job-search-bot/config";
import { CommandHandler } from "./handlers/command.handler.js";
import { MessageHandler } from "./handlers/message.handler.js";
import { createErrorHandler } from "./middleware/error.middleware.js";

export interface BotDependencies {
  readonly workflowService: WorkflowService;
  readonly logger: ILogger;
}

export function createBot(deps: BotDependencies): Bot {
  const env = getEnv();
  const bot = new Bot(env.TELEGRAM_BOT_TOKEN);

  const commandHandler = new CommandHandler({
    workflowService: deps.workflowService,
    logger: deps.logger.child({ module: "command_handler" }),
  });

  const messageHandler = new MessageHandler({
    workflowService: deps.workflowService,
    logger: deps.logger.child({ module: "message_handler" }),
  });

  const errorHandler = createErrorHandler(deps.logger);

  // ── Commands ──
  bot.command("start", (ctx) => commandHandler.handleStart(ctx));
  bot.command("help", (ctx) => commandHandler.handleHelp(ctx));
  bot.command("profile", (ctx) => commandHandler.handleProfile(ctx));
  bot.command("saved", (ctx) => commandHandler.handleSaved(ctx));
  bot.command("subscribe", (ctx) => commandHandler.handleSubscribe(ctx));
  bot.command("unsubscribe", (ctx) => commandHandler.handleUnsubscribe(ctx));
  bot.command("status", (ctx) => commandHandler.handleStatus(ctx));

  // ── Text messages ──
  bot.on("message:text", (ctx) => messageHandler.handleMessage(ctx));

  // ── Callback queries (inline button clicks) ──
  bot.on("callback_query:data", (ctx) => messageHandler.handleCallbackQuery(ctx));

  // ── Error handling ──
  bot.catch((err) => {
    const ctx = err.ctx;
    deps.logger.error(
      {
        error: err.error instanceof Error ? err.error.message : "Unknown error",
        ctx: ctx?.update?.message?.text,
      },
      "Bot error caught",
    );
    void errorHandler(err.error, ctx);
  });

  return bot;
}

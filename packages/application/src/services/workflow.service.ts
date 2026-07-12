import type {
  IJobRepository, IUserRepository, ILogger, IJobSource,
  IUsageRepository, IConversationRepository, ISavedSearchRepository,
  ICacheRepository,
} from "@job-search-bot/core";
import { AgentExecutionError } from "@job-search-bot/core";
import { JobSearchService } from "./job-search.service.js";
import { JobIngestionService } from "./job-ingestion.service.js";
import { ConversationService } from "./conversation.service.js";
import { SavedSearchService } from "./saved-search.service.js";
import { NotificationService } from "./notification.service.js";
import type { JobSearchResponseDto } from "../dto/job-search.dto.js";
import type { ProfileResponseDto } from "../dto/user-profile.dto.js";

export interface WorkflowServiceDependencies {
  readonly jobRepository: IJobRepository;
  readonly userRepository: IUserRepository;
  readonly jobSources: readonly IJobSource[];
  readonly cacheRepository: ICacheRepository;
  readonly conversationRepository: IConversationRepository;
  readonly savedSearchRepository: ISavedSearchRepository;
  readonly usageRepository: IUsageRepository;
  readonly logger: ILogger;
}

export type WorkflowResult =
  | { type: "job_search"; data: JobSearchResponseDto }
  | { type: "profile"; data: ProfileResponseDto }
  | { type: "help"; message: string }
  | { type: "error"; message: string; code?: string }
  | { type: "saved_searches"; searches: Array<{ id: string; name: string }> }
  | { type: "subscribed"; interval: string }
  | { type: "unsubscribed" }
  | { type: "status"; uptime: string; searchesToday: number; searchesTotal: number; savedCount: number };

export class WorkflowService {
  readonly jobSearchService: JobSearchService;
  readonly jobIngestionService: JobIngestionService;
  readonly conversationService: ConversationService;
  readonly savedSearchService: SavedSearchService;
  readonly notificationService: NotificationService;

  private readonly deps: WorkflowServiceDependencies;
  private readonly startedAt = Date.now();

  constructor(deps: WorkflowServiceDependencies) {
    this.deps = deps;
    this.jobSearchService = new JobSearchService(deps);
    this.jobIngestionService = new JobIngestionService(deps);
    this.conversationService = new ConversationService({
      conversationRepository: deps.conversationRepository,
      logger: deps.logger,
    });
    this.savedSearchService = new SavedSearchService({
      savedSearchRepository: deps.savedSearchRepository,
      jobRepository: deps.jobRepository,
      logger: deps.logger,
    });
    this.notificationService = new NotificationService({
      userRepository: deps.userRepository,
      jobRepository: deps.jobRepository,
      cacheRepository: deps.cacheRepository,
      logger: deps.logger,
    });
  }

  async handleUserMessage(userId: string, chatId: string, message: string): Promise<WorkflowResult> {
    this.deps.logger.info({ userId, messageLength: message.length }, "WorkflowService.handleUserMessage");

    // Track usage
    await this.deps.usageRepository.incrementSearches(userId);

    try {
      // Get or continue conversation session
      const session = await this.conversationService.getOrCreate(userId, chatId);
      await this.conversationService.updateContext(session, "lastQuery", message);

      const plan = await this.jobSearchService.planSearchIntent(message);

      if (!plan) {
        return {
          type: "help",
          message:
            "I can help you search for jobs! Try something like:\n" +
            "- \"Find me React developer jobs in Dubai\"\n" +
            "- \"Search for remote DevOps positions in Saudi\"\n" +
            "- \"Show my profile\"\n" +
            "- \"Save this search as 'react jobs'\"\n\n" +
            "Commands: /start /help /profile /subscribe /unsubscribe /saved /status",
        };
      }

      plan.userId = userId;

      // Check for "save this search" intent
      const saveMatch = message.match(/save this search as ['"]?([^'"]+)['"]?/i);
      if (saveMatch?.[1]) {
        await this.savedSearchService.save(userId, chatId, saveMatch[1].trim(), plan);
        return { type: "job_search", data: await this.runSearch(plan) };
      }

      return {
        type: "job_search",
        data: await this.runSearch(plan),
      };
    } catch (error) {
      this.deps.logger.error({ error, userId }, "WorkflowService.handleUserMessage failed");

      if (error instanceof AgentExecutionError) {
        return { type: "error", message: `AI agent error: ${error.message}`, code: "AGENT_ERROR" };
      }
      if (error instanceof Error && error.message.includes("rate limit")) {
        return { type: "error", message: "You're searching too fast. Please wait a moment.", code: "RATE_LIMITED" };
      }
      if (error instanceof Error && error.message.includes("network")) {
        return { type: "error", message: "Could not reach job sources. Try again later.", code: "NETWORK_ERROR" };
      }

      return { type: "error", message: "Sorry, something went wrong.", code: "UNKNOWN" };
    }
  }

  private async runSearch(plan: Parameters<WorkflowService["jobSearchService"]["searchJobs"]>[0]) {
    // Pipeline: parallel-fetch + combine + dedupe + persist, then prepare (rank),
    // then the telegram layer sends the formatted results to the user.
    const summary = await this.jobIngestionService.fetchAndPersist(plan);
    this.deps.logger.info(
      { fetched: summary.fetched, unique: summary.unique, inserted: summary.inserted, failed: summary.failed.length },
      "WorkflowService.runSearch ingested jobs",
    );

    const result = await this.jobSearchService.searchJobs(plan);
    // Surface ingestion health to the caller so the bot can tell the user when
    // every source failed (instead of a silent empty result list).
    if (summary.fetched === 0 && summary.failed.length > 0) {
      (result as { _ingestionFailed?: boolean })._ingestionFailed = true;
    }
    return result;
  }

  async handleStatus(userId: string): Promise<WorkflowResult> {
    const uptimeMs = Date.now() - this.startedAt;
    const uptime = `${Math.floor(uptimeMs / 3600000)}h ${Math.floor((uptimeMs % 3600000) / 60000)}m`;

    const todayResult = await this.deps.usageRepository.getToday(userId);
    const searchesToday = todayResult.match({ ok: (m) => m?.searches ?? 0, err: () => 0 });

    const totalResult = await this.deps.usageRepository.getUsageSince(userId, "2000-01-01");
    const searchesTotal = totalResult.match({ ok: (v) => v, err: () => 0 });

    const savedResult = await this.deps.savedSearchRepository.findByUserId(userId);
    const savedCount = savedResult.match({ ok: (s) => s.length, err: () => 0 });

    return { type: "status", uptime, searchesToday, searchesTotal, savedCount };
  }
}

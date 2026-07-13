import type { IJobRepository, IUserRepository, ILogger } from "@job-search-bot/core";
import { createJobSearchCriteria, calculateRankingFactors, calculateOverallScore } from "@job-search-bot/core";
import { createPlannerAgent } from "@job-search-bot/agent";
import { JobSearchTool, UserProfileTool } from "@job-search-bot/tools";
import { run } from "@openai/agents";
import type { JobSearchRequestDto, JobSearchResponseDto } from "../dto/job-search.dto.js";

/** Upper bound on how many jobs we rank and show to the user (enables pagination). */
export const MAX_RANKED_RESULTS = 50;

export interface JobSearchServiceDependencies {
  readonly jobRepository: IJobRepository;
  readonly userRepository: IUserRepository;
  readonly logger: ILogger;
}

export class JobSearchService {
  private readonly deps: JobSearchServiceDependencies;
  private readonly jobSearchTool: JobSearchTool;
  private readonly userProfileTool: UserProfileTool;
  private readonly plannerAgent = createPlannerAgent();

  constructor(deps: JobSearchServiceDependencies) {
    this.deps = deps;
    this.jobSearchTool = new JobSearchTool({
      jobRepository: deps.jobRepository,
      logger: deps.logger,
    });
    this.userProfileTool = new UserProfileTool({
      userRepository: deps.userRepository,
      logger: deps.logger,
    });
  }

  public async searchJobs(request: JobSearchRequestDto): Promise<JobSearchResponseDto> {
    this.deps.logger.info(
      { userId: request.userId, query: request.query },
      "JobSearchService.searchJobs",
    );

    const profile = await this.userProfileTool.getProfile(request.userId);
    const skills = request.skills ?? profile?.skills ?? [];

    const criteria = createJobSearchCriteria({
      query: request.query,
      skills,
      remote: request.remote,
      page: 0,
      limit: request.maxResults,
    });

    const searchResult = await this.jobSearchTool.execute(criteria);

    const defaultProfile = {
      userId: request.userId,
      telegramChatId: "",
      skills: [],
      preferredRemote: false,
      maxSearchDistance: 50,
      visaSponsorship: false,
      language: "en",
      companyPriorities: [] as string[],
      notificationEnabled: false,
      searchInterval: "manual" as const,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const rankedJobs = searchResult.jobs.map((job) => {
      const factors = calculateRankingFactors(
        job,
        profile ?? defaultProfile,
        criteria,
      );
      const score = calculateOverallScore(factors);
      return { job, score, factors };
    });

    rankedJobs.sort((a, b) => b.score - a.score);
    const capped = rankedJobs.slice(0, MAX_RANKED_RESULTS);

    this.deps.logger.info(
      {
        userId: request.userId,
        dbReturned: searchResult.jobs.length,
        ranked: rankedJobs.length,
        topScore: rankedJobs[0] ? Math.round(rankedJobs[0].score * 100) / 100 : 0,
        topJob: rankedJobs[0] ? `${rankedJobs[0].job.title} @ ${rankedJobs[0].job.company}` : null,
        usedProfile: Boolean(profile),
      },
      "JobSearchService.searchJobs: RANKED results",
    );

    return {
      jobs: capped.map((r) => ({
        id: r.job.id,
        title: r.job.title,
        company: r.job.company,
        location: `${r.job.location.city}, ${r.job.location.country}`,
        salary: r.job.salary
          ? `${r.job.salary.min} - ${r.job.salary.max} ${r.job.salary.currency}`
          : undefined,
        employmentType: r.job.employmentType,
        url: r.job.url,
        score: r.score,
        postedAt: r.job.postedAt,
        applyUrl: r.job.url,
        description: r.job.description,
      })),
      total: Math.min(searchResult.total, MAX_RANKED_RESULTS),
      source: "job_search_service",
    };
  }

  public async planSearchIntent(userMessage: string): Promise<JobSearchRequestDto | null> {
    this.deps.logger.info({ message: userMessage }, "JobSearchService.planSearchIntent: REQUEST (running PlannerAgent)");
    try {
      const result = await run(this.plannerAgent, userMessage);

      const raw = result.finalOutput;
      if (!raw) {
        this.deps.logger.warn({ message: userMessage }, "JobSearchService.planSearchIntent: agent returned empty output, falling back to regex");
        return null;
      }

      const output = typeof raw === "string" ? JSON.parse(raw) : raw;

      this.deps.logger.info(
        { intent: output.intent, extractedCriteria: output.extractedCriteria },
        "JobSearchService.planSearchIntent: RESPONSE (agent parsed intent)",
      );

      if (output.intent !== "search") {
        this.deps.logger.info({ intent: output.intent }, "JobSearchService.planSearchIntent: non-search intent, returning help");
        return null;
      }

      return {
        userId: "",
        query: output.extractedCriteria?.query,
        skills: output.extractedCriteria?.skills,
        location: output.extractedCriteria?.location,
        remote: output.extractedCriteria?.remote,
        maxResults: 10,
      };
    } catch (error) {
      this.deps.logger.error(
        { error: error instanceof Error ? error.message : String(error), message: userMessage },
        "JobSearchService.planSearchIntent: AGENT FAILED, falling back to regex keyword extraction",
      );
      // Fallback: extract clean keywords from raw message
      const cleaned = userMessage
        // Strip leading action phrases like "Find me", "Search for", etc.
        .replace(/^(?:find|search|show|get|look|i want|give me|tell me|need)\s+(?:me|us)?\s*/i, "")
        .replace(/^(?:find|search|show|get|look|i want|give me|tell me|need)\s*/i, "")
        // Remove noise words
        .replace(/\b(jobs?|positions?|roles?|openings?|opportunities?)\b/gi, "")
        .replace(/\b(in|for|at|near|within|around|of|the|a|an|me|us|i|all)\b/gi, "")
        .replace(/\s+/g, " ")
        .trim();
      return {
        userId: "",
        query: cleaned || userMessage,
        maxResults: MAX_RANKED_RESULTS,
      };
    }
  }
}

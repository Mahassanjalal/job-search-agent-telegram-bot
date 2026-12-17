import type {
  IUserRepository,
  INotificationOutboxRepository,
  ILogger,
  UserProfile,
} from "@job-search-bot/core";
import type { JobSearchService } from "./job-search.service.js";
import type { JobIngestionService } from "./job-ingestion.service.js";

export interface NotificationServiceDependencies {
  readonly userRepository: IUserRepository;
  readonly outboxRepository: INotificationOutboxRepository;
  readonly jobSearchService: JobSearchService;
  readonly jobIngestionService: JobIngestionService;
  readonly logger: ILogger;
}

export interface NotificationRunSummary {
  checked: number;
  due: number;
  queued: number;
  failed: number;
}

export class NotificationService {
  constructor(private readonly deps: NotificationServiceDependencies) {}

  async subscribe(userId: string, interval: "daily" | "weekly"): Promise<void> {
    const result = await this.deps.userRepository.findById(userId);
    if (!result.ok) throw new Error("Profile not found. Set up your profile first.");
    const saved = await this.deps.userRepository.save({
      ...result.value,
      notificationEnabled: true,
      searchInterval: interval,
      lastNotificationAt: undefined,
    });
    if (!saved.ok) throw saved.error;
  }

  async unsubscribe(userId: string): Promise<void> {
    const result = await this.deps.userRepository.findById(userId);
    if (!result.ok) return;
    const saved = await this.deps.userRepository.save({
      ...result.value,
      notificationEnabled: false,
      searchInterval: "manual",
    });
    if (!saved.ok) throw saved.error;
  }

  /** Finds due candidates and durably enqueues each unseen job alert. */
  async runDueNotifications(): Promise<NotificationRunSummary> {
    const result = await this.deps.userRepository.findSubscribed();
    if (!result.ok) throw result.error;

    let due = 0;
    let queued = 0;
    let failed = 0;

    for (const profile of result.value) {
      if (!this.isDue(profile)) continue;
      due++;

      try {
        if (!profile.skills.length && !profile.preferredLocation && !profile.preferredRemote) {
          this.deps.logger.warn(
            { userId: profile.userId },
            "Skipping alert: candidate profile has no search criteria",
          );
          // Avoid re-scanning an unusable subscription every minute. A later
          // profile edit can still be picked up on the next scheduled window.
          const skippedProfile = await this.deps.userRepository.save({
            ...profile,
            lastNotificationAt: new Date().toISOString(),
          });
          if (!skippedProfile.ok) throw skippedProfile.error;
          continue;
        }

        const request = {
          userId: profile.userId,
          skills: profile.skills,
          location: profile.preferredLocation
            ? profile.preferredLocation.city + ", " + profile.preferredLocation.country
            : undefined,
          remote: profile.preferredRemote ? true : undefined,
          maxResults: 10,
        };

        await this.deps.jobIngestionService.fetchAndPersist(request);
        const found = await this.deps.jobSearchService.searchJobs(request);

        // One durable outbox row per user/job gives stable idempotency across
        // scheduler restarts and overlapping scans. The worker owns delivery.
        for (const job of found.jobs.slice(0, 10)) {
          const message = [
            "New job match",
            job.title + " — " + job.company,
            job.location,
            job.url,
          ].join("\n");
          const enqueued = await this.deps.outboxRepository.enqueue({
            idempotencyKey: "job-alert:" + profile.userId + ":" + job.id,
            userId: profile.userId,
            chatId: profile.telegramChatId,
            message,
          });
          if (!enqueued.ok) throw enqueued.error;
          if (enqueued.value) queued++;
        }

        // Advance the schedule only after all matches have been persisted to
        // the outbox. Failed enqueue operations leave the profile due for retry.
        const savedProfile = await this.deps.userRepository.save({
          ...profile,
          lastNotificationAt: new Date().toISOString(),
        });
        if (!savedProfile.ok) throw savedProfile.error;
      } catch (error) {
        failed++;
        this.deps.logger.error(
          {
            userId: profile.userId,
            error: error instanceof Error ? error.message : String(error),
          },
          "Scheduled job alert enqueue failed",
        );
      }
    }

    return { checked: result.value.length, due, queued, failed };
  }

  private isDue(profile: UserProfile): boolean {
    if (!profile.notificationEnabled || profile.searchInterval === "manual") return false;
    if (!profile.lastNotificationAt) return true;
    const lastRun = new Date(profile.lastNotificationAt).getTime();
    if (!Number.isFinite(lastRun)) return true;
    const period = profile.searchInterval === "daily" ? 86_400_000 : 7 * 86_400_000;
    return Date.now() - lastRun >= period;
  }
}

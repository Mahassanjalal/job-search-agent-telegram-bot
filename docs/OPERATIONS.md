# Operations and release checklist

## Current deployment contract

- The Telegram bot uses long polling.
- SQLite is supported for a single running instance with persistent storage.
- The bot process scans daily/weekly subscriptions once per minute and writes one idempotent outbox row per user/job alert.
- Run the delivery worker separately with `pnpm --filter @job-search-bot/telegram start:worker`; it polls every five seconds and uses database-backed leases, bounded retries and dead-letter state. The Docker image uses `start:all` to supervise the bot and worker in one container, sharing the same local database volume. If either process exits, the supervisor terminates its peer and exits so the platform can restart the service.
- The bot scheduler and worker must use the same persistent SQLite file on the same host/volume. Run one scheduler instance. Do not share a SQLite file across hosts or treat this as multi-region/multi-host scaling.

## Startup checks

1. Validate required environment variables and keep secrets outside source control.
2. Verify the SQLite volume is writable and backed up.
3. Generate Prisma Client during the build.
4. Apply checked-in migrations with `prisma migrate deploy`.
5. Verify Chromium exists when browser-backed sources are enabled.
6. Confirm the bot and worker can call Telegram and the configured model provider.
7. Confirm the worker process is running and using the same `DATABASE_URL` as the bot.
8. For Railway/Docker deployments, keep bot and worker in the same service/container when using SQLite; do not create a second service with a separate volume and expect it to see the same outbox.

## Database changes

- Create schema changes with `prisma migrate dev` in development.
- Commit both `schema.prisma` and generated migration SQL.
- Apply only reviewed migrations with `prisma migrate deploy`.
- Existing installations must baseline the initial migration once; see [DATA_MIGRATIONS.md](DATA_MIGRATIONS.md).
- Back up before migrations. Never use `db push` or `--accept-data-loss` in production.
- SQLite rollback is restore-from-backup. Verify backup integrity and restore procedures regularly.

## Monitoring

The bot exposes `GET /health/live` (process liveness), `GET /health/ready` (database readiness) and `GET /metrics` (Prometheus exposition) on `HEALTH_PORT` (default 8080). The notification worker exposes the same routes on `WORKER_HEALTH_PORT` (default 8081). Restrict these ports to the internal network; do not publish them directly to the public internet. Docker's health check probes the bot readiness route.

Current metrics include per-source request outcomes and duration histograms, plus notification delivery outcomes. Metrics are process-local and reset on restart; use a Prometheus-compatible scraper for collection and alerting.

Track:
- Source success/failure counts, latency and last successful fetch.
- Fetched, deduplicated, inserted and stale job counts.
- Search latency and result count.
- Notification due/queued counts, outbox pending/processing/dead counts, oldest pending age, delivery attempts and Telegram API errors.
- LLM request count, latency, failures and token/cost estimates.

Alert when every configured source fails, scheduled notifications fall behind, or Telegram/model provider errors persist. Avoid logging raw user messages, CVs, complete prompts, bot tokens or full profile payloads.

## Incident handling

1. Disable the affected source or notification subscription if it is causing repeated failures.
2. Preserve redacted logs and correlation identifiers.
3. For database issues, stop writes and take a copy before repair.
4. Restore from the last verified backup if a migration or storage failure corrupts SQLite.
5. Re-enable traffic only after profile, saved-search and job reads are verified.

## Known limitations

- Currency conversion is not implemented.
- Sponsorship extraction is heuristic; unknown must remain unknown.
- Public job-board scraping can be blocked or break after markup changes.
- Notification scheduling still runs in the bot process; only delivery is delegated to a standalone worker.
- Outbox delivery is at-least-once, not exactly-once. A crash between Telegram accepting a message and marking the row sent can lead to a duplicate after the 60-second lease expires.
- Inspect dead-letter metadata with `pnpm --filter @job-search-bot/telegram notifications:admin -- list-dead [limit]`. Requeue one record with `pnpm --filter @job-search-bot/telegram notifications:admin -- requeue-dead <outbox-id>`. The list intentionally omits message bodies. Requeue only after correcting the underlying recipient/provider issue; the normal worker handles delivery.
- SQLite requires the bot and worker to share one local persistent volume; use PostgreSQL before deploying across hosts.
- Ranking weights require evaluation against labeled outcomes.
- The bot supports `/exportdata` and confirmed `/deletedata` in private chats. Daily retention defaults are configurable through `RETENTION_*_DAYS`: 90 days for conversations, 365 days for saved searches/search history/usage metrics, 90 days for sent notification payloads and 30 days for dead-letter payloads. Notification payloads are scrubbed while idempotency tombstones remain. Provider/model retention is governed by their respective terms and is not controlled by this database cleanup.

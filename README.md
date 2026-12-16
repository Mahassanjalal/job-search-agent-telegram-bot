# Job Search Agent Telegram Bot

An AI-assisted Telegram job-search application built with TypeScript, pnpm workspaces, the OpenAI Agents SDK, Gemini's OpenAI-compatible endpoint, Prisma/SQLite, Playwright and multiple job sources.

## Capabilities

- Natural-language search intent parsing with a structured planner.
- Job collection from Google Jobs via SerpAPI (optional), Jobicy, Remote OK, Indeed and LinkedIn public job pages.
- Job normalization, deduplication and persistence.
- Heuristic extraction of skills, seniority and explicit visa-sponsorship signals.
- Deterministic, explainable ranking against a candidate profile.
- Saved searches, conversation context, usage tracking and Telegram pagination.
- Daily/weekly Telegram alerts persisted to a SQLite outbox with per-user/job idempotency, leased claims and bounded retries.
- Graceful shutdown and basic per-user message throttling.

## Architecture

```text
Telegram adapter -> Application workflow -> Planner (structured intent only)
                                      |
Job sources -> Ingestion -> Normalize -> Dedupe -> Prisma repositories
                                      |
Candidate profile + search criteria -> Deterministic filters and ranking
Notification scheduler (bot process) -> SQLite notification outbox -> standalone worker -> Telegram
```

The LLM assists with intent parsing. Authorization, persistence, filtering and ranking are application/domain responsibilities. A ranking score is a heuristic relevance signal, not a probability of receiving an interview.

## Requirements

- Node.js 22+
- pnpm 10+
- Telegram Bot token
- Gemini API key
- SerpAPI key (optional)
- Chromium dependencies for browser-backed sources

## Local setup

1. Copy `.env.example` to `.env` and configure credentials.
2. Create the SQLite data directory: `mkdir -p packages/infrastructure/src/prisma/data`.
3. Install dependencies: `pnpm install --frozen-lockfile`.
4. Generate Prisma Client: `pnpm --filter @job-search-bot/infrastructure db:generate`.
5. Apply checked-in migrations: `pnpm --filter @job-search-bot/infrastructure db:deploy`.
6. Install Chromium: `pnpm --filter @job-search-bot/infrastructure exec playwright install chromium`.
7. Start the bot/scheduler: `pnpm --filter @job-search-bot/telegram start`.
8. In a second process on the same host and using the same SQLite database, start the delivery worker: `pnpm --filter @job-search-bot/telegram start:worker`. For a single-container deployment, use `pnpm --filter @job-search-bot/telegram start:all` to supervise both processes.

For an existing database created with the previous `prisma db push` workflow, follow [the one-time baseline procedure](docs/DATA_MIGRATIONS.md) before running migrations. Do not run the initial migration SQL against an already populated database.

## Commands

| Command | Description |
|---|---|
| /start | Welcome and quick actions |
| /help | Command reference |
| /profile | Show saved profile |
| /saved | List saved searches |
| /subscribe | Select daily or weekly alerts |
| /unsubscribe | Disable alerts |
| /status | Usage statistics |
| /exportdata | Download a JSON export of your personal data (private chat only) |
| /deletedata | Request permanent deletion of your personal data (private chat only, with confirmation) |

Example: Find senior Node.js and Angular jobs in Riyadh.

## Database workflow

- Create a development migration after changing `schema.prisma`: `pnpm --filter @job-search-bot/infrastructure db:dev`.
- Apply committed migrations in deployment: `pnpm --filter @job-search-bot/infrastructure db:deploy`.
- Inspect migration state: `pnpm --filter @job-search-bot/infrastructure db:status`.
- Never use `prisma db push` or `--accept-data-loss` for production deployment.
- Never commit local database files.

See [Database migrations](docs/DATA_MIGRATIONS.md).

## Quality checks

```bash
pnpm --filter @job-search-bot/infrastructure db:generate
pnpm -r typecheck
pnpm test
pnpm build
```

GitHub Actions also deploys migrations against clean and existing SQLite databases, runs type checks, package tests and builds, and builds the production Docker image.

## Health and metrics

The bot exposes `/health/live` and `/health/ready` plus Prometheus metrics at `/metrics` on port 8080. The worker exposes the same endpoints on port 8081. Restrict both ports to your private network. The Docker image runs as the non-root `node` user, stores SQLite data under `/data/jobs.db`, and includes a readiness health check. Mount a persistent volume at `/data`.

## Operational limitations

- The bot process scans due subscriptions and enqueues alerts. A separate `start:worker` process claims and delivers them from the durable SQLite outbox. Run one scheduler instance. The Docker image's default startup runs both under a small supervisor; if either exits, the container exits so the platform can restart the service.
- The worker uses 60-second leases, sequential batches of ten, up to eight attempts and exponential backoff capped at one hour. Telegram `retry_after` is respected and permanent 4xx failures are dead-lettered immediately. Operators can inspect/requeue dead letters with `pnpm --filter @job-search-bot/telegram notifications:admin -- list-dead` and `... -- requeue-dead <outbox-id>`; see [OPERATIONS.md](docs/OPERATIONS.md).
- Delivery is at-least-once. A crash after Telegram accepts a message but before the database acknowledgement can result in a duplicate after lease expiry; Telegram's send API does not provide an idempotency key.
- Bot and worker must share the same persistent SQLite file on the same host/volume. Do not mount the SQLite file across multiple hosts or assume this enables horizontally scaled scheduling. PostgreSQL is required for a multi-host deployment.
- Public job-board HTML and anti-bot controls can break browser-backed sources. Prefer official APIs/feeds where available and respect each provider's terms.
- Visa sponsorship extraction is heuristic. Unknown is not proof of sponsorship; verify with employers.
- Salary currencies are not converted. Salary comparisons only apply when currencies match.
- Some sources expose partial descriptions, reducing skill and seniority extraction quality.
- SQLite is intended for a single-instance deployment. A multi-replica deployment requires a PostgreSQL migration and a separate durable worker/queue architecture.

## Security and privacy

Never commit `.env`, API keys, tokens, local databases or logs. Avoid logging raw user messages, CVs, profile contents or application data. Users can export data with `/exportdata` and request deletion with `/deletedata` in a private chat. Retention runs daily; defaults are 90 days for conversations, 365 days for saved searches, search history and usage metrics, 90 days for sent notification payloads, and 30 days for dead-letter payloads. Configure these periods with the `RETENTION_*_DAYS` variables. Notification payloads are scrubbed while idempotency tombstones remain to prevent duplicate enqueue.

## Production hardening

The phased implementation status, acceptance criteria and deployment limitations are tracked in [docs/PRODUCTION_READINESS_PLAN.md](docs/PRODUCTION_READINESS_PLAN.md).

## License

MIT

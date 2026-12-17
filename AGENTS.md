# AGENTS.md — Job Search Agent Telegram Bot

This file is the current engineering map for code changes. Prefer source code and executable tests over stale comments or older architecture descriptions. Keep this file, README and deployment docs aligned whenever runtime behavior changes.

## 1. Current application

A TypeScript/pnpm workspace Telegram bot that collects jobs from configured sources, normalizes and persists postings, then ranks them deterministically against candidate preferences. The OpenAI Agents SDK is used for natural-language search planning with Gemini through an OpenAI-compatible endpoint.

### Runtime truth

- The live AI flow invokes the **PlannerAgent** for intent extraction. The SearchAgent, RankingAgent, FormatterAgent and ProfileAgent factories/prompts exist but are not currently part of the live request path.
- Ranking is deterministic in `packages/core/src/domain/job-ranking.ts`; Telegram formatting is manual in `packages/telegram/src/formatting/markdown.formatter.ts`.
- Profile persistence is wired through `WorkflowService.userProfileService`; current natural-language profile extraction is primarily regex/skill extraction in `WorkflowService.parseProfileUpdate`, not the ProfileAgent.
- Daily/weekly subscription scans run once per minute in the Telegram bot process and enqueue alerts into the SQLite `notification_outbox` table.
- Delivery is handled by a separate `pnpm --filter @job-search-bot/telegram start:worker` process. It claims rows with database-backed leases, retries with exponential backoff and moves exhausted rows to `dead`.
- Outbox idempotency is per `(userId, jobId)` via a unique key. Delivery is at-least-once: a crash after Telegram accepts a message but before `markSent` can cause a duplicate after lease expiry.
- Bot and worker must share the same local persistent SQLite database file. Use one scheduler; do not share SQLite across hosts or infer multi-host support.
- Per-user message throttling currently uses a process-local Map in the Telegram message handler; it is not distributed.
- Job ingestion resolves a supplied location with the core location resolver. Do not reintroduce a hardcoded default country.
- SerpAPI is enabled only when `SERPAPI_API_KEY` is configured; Jobicy, Remote OK, Indeed and LinkedIn adapters are wired in the Telegram composition root.
- SQLite is the current database and is suitable only for a single running instance with persistent storage. PostgreSQL and multi-replica operation require deliberate repository SQL and worker changes.

## 2. Stack and package layout

| Package | Responsibility |
|---|---|
| `packages/config` | Zod-validated environment configuration and dotenv loading |
| `packages/core` | Domain schemas/factories, typed errors, Result type and ports |
| `packages/agent` | OpenAI Agents SDK agent factories, prompts and Gemini provider configuration |
| `packages/tools` | Thin typed wrappers over application/domain capabilities |
| `packages/application` | Search, ingestion, profile, saved-search, conversation, workflow and notification services |
| `packages/infrastructure` | Prisma/SQLite, Redis, HTTP, Playwright, job-source adapters and repositories |
| `packages/telegram` | GrammY bot, command/message/callback handlers, formatting and process composition |

Dependency direction: Telegram → application → agents/tools/infrastructure → core. Keep domain code independent from infrastructure and Telegram.

## 3. Live request flow

```text
Telegram update
  -> MessageHandler / CommandHandler
  -> WorkflowService
  -> ConversationService + profile intent parsing
  -> PlannerAgent (search intent) or deterministic fallback
  -> JobIngestionService
       -> configured IJobSource adapters in parallel
       -> normalize / cross-source dedupe
       -> IJobRepository.saveMany
  -> JobSearchService
       -> repository filters
       -> deterministic ranking factors and overall score
       -> matched/missing skills
  -> MarkdownV2 formatter and Telegram reply
```

Commands include `/start`, `/help`, `/profile`, `/saved`, `/subscribe`, `/unsubscribe` and `/status`. Callback data is handled in `packages/telegram/src/handlers/message.handler.ts`.

## 4. Important implementation details

- Job and profile validation lives in `packages/core/src/domain`.
- Ranking factors include skills, experience, salary, location, remote preference, company priority, recency, employment type, visa sponsorship and language.
- Sponsorship states are `available`, `not_available` and `unknown`. Unknown must never be described as confirmed sponsorship.
- Salary comparisons require matching currencies. Do not apply implicit FX conversion.
- `JobIngestionService` uses `Promise.allSettled` to isolate provider failures and records fetched/unique/inserted/failed counts.
- `PrismaJobRepository` and `PrismaUserRepository` include raw SQL upserts; treat column names and parameter binding as critical. Use parameterized values; never interpolate user data into SQL.
- `SearchHistory` exists in the schema but is not currently a complete user-facing history feature.
- The durable notification outbox is stored in SQLite; Redis is not the notification queue. Manual searches can still return partial results when a provider fails.

## 5. Database workflow

Prisma schema: `packages/infrastructure/src/prisma/schema.prisma`.

Use checked-in Prisma Migrate SQL. Do not use `prisma db push` in production and never use `--accept-data-loss`.

- Generate client: `pnpm --filter @job-search-bot/infrastructure db:generate`
- Create a development migration: `pnpm --filter @job-search-bot/infrastructure db:dev`
- Apply committed migrations: `pnpm --filter @job-search-bot/infrastructure db:deploy`
- Inspect migration state: `pnpm --filter @job-search-bot/infrastructure db:status`

For an existing SQLite database created before migrations were introduced, back it up and follow `docs/DATA_MIGRATIONS.md` to baseline `20261216000000_initial_schema` exactly once. Never execute the baseline SQL against an already populated database.

Local database files, journals, tokens, `.env` and logs must not be committed. A local SQLite file was removed from version control during the production-hardening work.

## 6. Configuration and operations

Required configuration:
- `TELEGRAM_BOT_TOKEN`
- `GEMINI_API_KEY`
- `DATABASE_URL`

Operational configuration:
- Redis infrastructure adapters remain available for future integrations but are not currently required by the bot or notification worker runtime.
- `SERPAPI_API_KEY` — optional Google Jobs source.
- `PLAYWRIGHT_HEADLESS`, `LOG_LEVEL`, `NODE_ENV`.

The bot process owns subscription scanning and browser-backed ingestion. The separate notification worker owns outbox delivery. Run the worker with the same SQLite `DATABASE_URL` and persistent volume as the bot. Graceful shutdown must stop timers and close browser/Prisma/Redis clients. SQLite still limits deployment to one host; use PostgreSQL and a deliberate scheduler/worker topology before multi-host scaling.

## 7. Engineering conventions

- Strict TypeScript; avoid `any`; use `unknown` and narrow it.
- Use Zod schemas at external/application boundaries.
- Use constructor dependency injection and core ports for infrastructure.
- Use `Result<T,E>` for expected failures; use typed domain/application/infrastructure errors.
- Keep Telegram handlers thin; business rules belong in application/domain services.
- Agents do not access external APIs directly. Tools expose capabilities; prompts live in `packages/agent/src/prompts`.
- Use parameterized SQL. Never log raw candidate queries, CV content, profile payloads, tokens or private application data.
- Add tests at the layer being changed. Mock providers, Telegram, Redis and database boundaries.
- Use conventional commits: `feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `chore:`.

## 8. Quality checks

```bash
pnpm install --frozen-lockfile
pnpm --filter @job-search-bot/infrastructure db:generate
pnpm -r typecheck
pnpm -r test
pnpm -r build
```

GitHub Actions also verifies clean SQLite migration deployment and the legacy SQLite baseline path. A check is complete only when the corresponding CI run passes.

## 9. Known production gaps — do not paper over

1. Subscription scanning still runs in the Telegram process; move scheduling/ingestion into a separately managed scheduler before scaling independently.
2. The durable outbox provides leases, retries and dead-letter state, but Telegram delivery remains at-least-once. Add an operator replay workflow and delivery reconciliation.
3. Source adapters need consistent timeout/retry/jitter/circuit-breaker policies and health metrics.
4. Candidate profile extraction/update semantics and matching filters need broader end-to-end tests.
5. Data export, deletion and retention controls need implementation before treating this as a multi-user hosted product.
6. Observability needs correlation IDs, metrics/traces, queue/scheduler lag and actionable alerts.
7. SQLite and raw SQL repositories are not a multi-replica/PostgreSQL deployment. Audit SQL portability and add a deliberate migration before changing topology.
8. Public job-board scraping is fragile and subject to provider terms/access controls. Prefer official feeds/APIs where available; do not claim guaranteed coverage.

See `docs/PRODUCTION_READINESS_PLAN.md` for phased scope and acceptance criteria.

# Production Readiness Plan

## Goal

Turn the existing Telegram-first job discovery assistant into a dependable, privacy-conscious job-search product. Preserve the current TypeScript/pnpm workspace architecture and deterministic ranking approach. Avoid replacing working components with a speculative rewrite.

## Audited baseline

The current `main` branch contains:
- TypeScript workspace packages for core/domain, application, infrastructure, agent, tools, config and Telegram.
- Prisma with a SQLite datasource; the README and Docker startup currently use `prisma db push`.
- Redis cache implementation, multiple HTTP/browser-backed job sources, and an in-process notification scheduler started by the Telegram process.
- Profile, saved-search, conversation, usage and job persistence.
- Domain ranking factors for skills, experience, salary, location, remote preference, company priority, recency, employment type, visa sponsorship and language.
- Vitest tests across core, application, infrastructure and Telegram, plus a GitHub Actions workflow.

The current deployment documentation contains conflicting instructions about database persistence and schema application. A SQLite database file is also tracked in the repository despite database ignore rules. This plan removes that artifact from version control; it must not be treated as a production data store.

## Target architecture

1. **Telegram adapter** — command/message/callback handling only; no business logic or process-local correctness state.
2. **Application services** — profile management, search orchestration, ingestion, ranking, saved searches, applications and notification use cases.
3. **Domain** — validated candidate/job models, explicit sponsorship evidence, normalized skills, explainable ranking and deterministic filters.
4. **Infrastructure** — versioned database migrations, repositories, source adapters, Redis coordination/cache, durable queue and observability.
5. **Workers** — a separately running notification delivery worker. For the current SQLite topology, subscription scanning remains in the single bot process; a separate scheduler and ingestion workers are required before multi-host scaling.
6. **Agent layer** — structured intent extraction and optional enrichment only. LLM output is untrusted input; authorization, filtering, ranking and persistence remain deterministic.

## Delivery phases

### Phase 0 — Baseline and safety
- Keep all work on this feature branch; never write to `main`.
- Capture baseline CI, inspect existing source contracts and avoid destructive schema changes.
- Remove committed local database artifacts and verify ignore rules.
- Make setup/deployment instructions consistent.

### Phase 1 — Database lifecycle and data integrity
- Introduce checked-in Prisma SQL migrations and a migration lock file.
- Replace startup `db push` with `migrate deploy`; do not use `--accept-data-loss`.
- Provide a documented one-time baseline procedure for existing SQLite installations.
- Add migration deployment to CI against a clean temporary SQLite database.
- Add indexes only for demonstrated query patterns; retain backward-compatible columns and defaults.

### Phase 2 — Candidate profile correctness
- Validate and normalize skills, salary ranges, ISO currency/country codes, experience and preferences at the application boundary.
- Make profile updates true partial updates: omitted values must remain unchanged; explicit false and empty values must be distinguishable from omission.
- Persist Telegram identity independently of user-supplied chat context.
- Add profile update and persistence regression tests.

### Phase 3 — Job ingestion and data quality
- Normalize source URLs, provider IDs, locations, salary/currency, employment type, skills and timestamps.
- Deduplicate by canonical URL/provider identity, then by conservative title/company/location fingerprints.
- Add source timeouts, bounded concurrency, retries with jitter, per-source circuit breakers and source health metrics.
- Keep source failures isolated; report partial success accurately and never represent a failed source as an empty result.
- Record provenance and freshness; expire or flag stale postings without silently deleting user history.

### Phase 4 — Matching and ranking
- Normalize aliases and seniority consistently.
- Separate hard filters from soft ranking; enforce explicit visa requirements as a filter when requested.
- Preserve sponsorship states `available`, `not_available`, and `unknown`; unknown must never be presented as confirmed sponsorship.
- Treat salary comparisons as valid only for matching currencies; never invent FX conversions.
- Return factor-level explanations and matched/missing skills.
- Add deterministic fixtures and regression tests for remote, location, salary, seniority, language, sponsorship and missing-data edge cases.

### Phase 5 — Notifications and distributed execution
- Keep subscription scanning in one bot process for the current SQLite single-host topology; move scanning to a separately managed scheduler when migrating to PostgreSQL/multi-host deployment.
- Use the durable SQLite outbox with idempotency keys, leased claims, bounded retries, exponential backoff, dead-letter handling and operator replay tooling.
- Atomically claim due notifications and record delivery attempts; do not use a cache read followed by a separate write as a uniqueness guarantee.
- Respect Telegram rate limits and `retry_after`, dead-letter permanent recipient errors, and isolate one recipient's failure from the rest.
- Add multi-worker tests and a single-instance deployment mode for local development.

### Phase 6 — Security and privacy
- Validate Telegram user/chat identity on every command and callback; scope every query to the authenticated user.
- Bound input sizes, callback payloads, source response sizes and LLM output sizes.
- Never log raw CVs, tokens, complete prompts, user messages or sensitive profile fields.
- Add explicit data export/deletion and configurable retention for profiles, conversations, saved searches and application history.
- Document third-party source collection, privacy limitations and user responsibilities; do not bypass source access controls.

### Phase 7 — Reliability and observability
- Structured logs with correlation IDs and redaction.
- Metrics for source success/failure/latency, ingestion counts, search latency, queue depth/lag, notification delivery, retries and LLM cost/latency.
- Health/readiness checks for database and optional dependencies.
- Graceful shutdown that stops accepting work, drains in-flight jobs and closes clients.
- Alert on total source outage, scheduler lag, queue backlog and repeated notification failure.

### Phase 8 — Quality gates and release
- Unit, repository integration, migration, source contract, Telegram handler and workflow tests.
- CI: frozen install, Prisma generation, migration deploy, lint, typecheck, tests, build, dependency/security audit.
- Container image runs as non-root, uses a persistent data mount only when SQLite is selected, has deterministic startup and receives no secrets at build time.
- Document rollback, backup/restore, migration baseline, incident response and release checklist.

## Acceptance criteria

- A clean database can be created exclusively through checked-in migrations.
- Existing SQLite installations have an explicit, tested baseline procedure and retain their data.
- CI verifies migration deployment, type safety, tests and build.
- A source outage does not prevent healthy sources from returning results and is visible in logs/metrics.
- Ranking is deterministic, explainable and tested; unknown sponsorship is not treated as confirmed.
- Repeated scheduling uses a durable per-user/job idempotency key to avoid inserting duplicate outbox records.
- Notification delivery runs in a separate process and recovers expired leases; delivery is at-least-once because Telegram does not provide a send idempotency key. Docker supervises bot and worker in one container for SQLite deployments.
- SQLite bot/worker deployment is restricted to one host with a shared persistent volume; multi-host workers require PostgreSQL.
- User data is scoped, redacted in logs, exportable and deletable.
- README and deployment docs describe the same supported deployment topology.

## Explicit non-goals for this hardening pass

- Automatically applying to jobs or sending unsolicited recruiter messages.
- Claiming that public-site scraping is guaranteed or officially supported by job boards.
- Treating an LLM score as a probability of interview success.
- Currency conversion without a maintained, timestamped exchange-rate provider.
- Promising sponsorship unless the employer/source explicitly confirms it.

## Implementation status

### Implemented on this branch
- [x] Create an isolated feature branch from the current `main`; no default-branch writes.
- [x] Add a Prisma SQLite baseline migration and migration lock file matching the current schema.
- [x] Add migration scripts and replace Docker startup schema mutation with `prisma migrate deploy`.
- [x] Document the one-time baseline procedure for existing SQLite installations and backup/rollback precautions.
- [x] Update README, deployment and operations guidance to use the same migration and single-instance contract.
- [x] Remove the committed local SQLite database artifact; `.gitignore` already excludes local DB files.
- [x] Add CI verification for clean SQLite migration deployment and existing-database baselining.
- [x] Redact raw candidate query, skill and location values from ingestion logs.
- [x] Fail closed when notification deduplication reads fail; do not silently treat Redis errors as cache misses.
- [x] Count only actual Telegram deliveries and only mark the five jobs actually included in a Telegram message as notified.
- [x] Add regression tests for notification cache failures, empty result batches, Telegram message limits and ingestion-log redaction.
- [x] Refresh `AGENTS.md` and the contribution guide so they describe current runtime behavior and the migration workflow.
- [x] GitHub Actions passed Prisma generation, clean migration deployment, existing SQLite baselining, typecheck, all package tests and build at commit `dc09fcc50c7948ab6daf09548c29f5cbe973ded5` (before the outbox changes).

### Implemented in the next hardening slice
- [x] Add a versioned `notification_outbox` table with unique idempotency keys and query indexes.
- [x] Add a Prisma repository with transactional optimistic claims, 60-second leases, expired-lease recovery and worker-token guarded acknowledgements.
- [x] Enqueue one durable alert per user/job so repeated scans do not create duplicate queue records.
- [x] Add a standalone `start:worker` process that polls the outbox independently of Telegram long polling.
- [x] Add sequential delivery, bounded batches, exponential retry backoff (up to one hour), eight-attempt limit and a `dead` state.
- [x] Add application tests for idempotent scheduling, enqueue failures, empty results, scan limits, delivery success, retries, dead-lettering and claim failures.
- [x] Add SQLite repository integration tests for idempotency, claims, lease recovery, retry availability and dead-letter behavior.
- [x] Add an operator CLI to inspect dead-letter metadata without exposing stored message bodies and explicitly requeue a selected row.
- [x] Respect Telegram `retry_after` values and dead-letter permanent 4xx recipient errors without exhausting the full retry budget.
- [x] Add a process supervisor so the Docker image starts both bot and worker against the same SQLite file and restarts the container if either exits.
- [x] Avoid repeated scans of profiles without usable search criteria; preserve remote-only profile searches.
- [x] Update deployment, operations and engineering docs with separate bot/worker processes and SQLite same-host constraints.

### Current branch implementation status

- [x] Versioned SQLite baseline/outbox migrations, clean-database CI deployment and existing-database baseline verification.
- [x] Durable notification outbox with idempotency, leased claims, retry/backoff, rate-limit handling, dead-letter inspection and operator requeue.
- [x] Separate notification worker, process supervisor, non-root Docker runtime, persistent `/data` volume and Docker readiness check.
- [x] Source-level timeout boundaries, bounded per-ingestion concurrency, retry jitter, circuit breakers and Prometheus-format source health metrics.
- [x] Candidate profile DTO validation, bounded values, safe partial updates, explicit clearing and profile regression tests.
- [x] Planner output schema validation, bounded search input, sponsorship hard filtering and currency-safe salary filtering that retains salary-unknown listings.
- [x] Factor-level ranking explanations, matched/missing skills and explicit sponsorship evidence in result messages.
- [x] Private-chat personal-data export and confirmed deletion; configurable daily retention for conversations, saved searches, search history, usage metrics and notification payloads.
- [x] Redacted search diagnostics, Telegram update correlation IDs, bot/worker liveness and database-readiness endpoints, plus process-local Prometheus metrics.
- [x] Dependabot configuration for weekly package and GitHub Actions update pull requests.
- [x] Updated README, operations and migration guidance.

### Verification

- [ ] Re-run the full CI pipeline on the final branch head after the latest security, retention and repository-test changes.
- [ ] Build the Docker image in CI and verify the non-root runtime/healthcheck path; the existing workflow currently verifies TypeScript builds, tests and SQLite migration paths but does not execute a Docker build.
- [ ] Run a staging smoke test with real Telegram, Gemini and configured job-source credentials. CI does not validate third-party API availability or actual message delivery.

### Remaining release limitations

- SQLite remains the only configured Prisma provider. The supported deployment is one host with one bot scheduler and one notification worker sharing the same persistent volume. PostgreSQL, multi-host scheduling and horizontally scaled ingestion are intentionally not enabled by this PR.
- Subscription scanning still runs in the bot process. Move it to a separately managed scheduler before adding bot replicas.
- Telegram delivery is at-least-once. A crash after Telegram accepts a message but before the outbox acknowledgement can produce a duplicate; the Telegram send API does not provide an idempotency key.
- Source timeouts bound how long the workflow waits, but the current source interface does not propagate an AbortSignal to cancel every underlying browser/network operation.
- Metrics are process-local and reset on restart. There is no OpenTelemetry distributed tracing, alert-rule provisioning, durable metrics backend or LLM token/cost accounting in this PR.
- Retention controls database-owned records only. Retention by Telegram, Gemini and third-party job sources is governed by their respective terms and settings.
- Public job-board scraping remains subject to provider terms, anti-bot controls and markup changes; use official APIs/feeds where available.
- A ranking score is a deterministic heuristic, not a calibrated probability. Validate weights against labeled outcomes before using it for high-impact decisions.
- The project has not been deployed to a live production environment by this PR; backup/restore and provider smoke tests must be completed in the target hosting account.

This PR hardens the current single-host SQLite deployment and closes the application-level phases that can be verified in repository CI. The limitations above are deliberate release gates, not features to claim as completed.

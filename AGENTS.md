# AGENTS.md — Job Search Agent Telegram Bot

Technical map of the codebase for refactoring, modification, and feature work.
Read this alongside `README.md` (user-facing) and `docs/CONTRIBUTING.md` (conventions).

---

## 1. What This App Is

A **pnpm monorepo** multi-agent Telegram bot that searches for jobs and ranks them
against a user profile. It is built as a **clean/hexagonal architecture** with 7
TypeScript packages. The AI layer uses the **OpenAI Agents SDK (`@openai/agents`)**
running **Google Gemini** through Gemini's OpenAI-compatible chat-completions
endpoint. Job data is persisted in **SQLite via Prisma**; **Redis** is wired but
optional. Telegram is handled with **GrammY**.

> **Runtime reality check (important for refactors):** Despite the README/AGENTS
> narrative, several advertised AI agents and features are **defined but not wired
> into the live flow**. See §10 "Technical Reality & Known Gaps" before changing
> anything — the bot's actual behavior differs from the docs in meaningful ways.

---

## 2. Tech Stack

| Concern | Choice |
|---|---|
| Package manager | pnpm 10 (workspace: `packages/*`) |
| Language | TypeScript 5, strict, ESM (`"type": "module"`) |
| Telegram | `grammy` v1.22 |
| AI / agents | `@openai/agents` v0.11 (uses Gemini, chat-completions mode) |
| AI model | Google Gemini (`gemini-2.0-flash` default) via `generativelanguage.googleapis.com/v1beta/openai/` |
| DB | SQLite + `@prisma/client` v5 |
| Cache | `ioredis` v5 (optional, not actively used in flows) |
| Browser scraping | `playwright` v1.45 (Indeed, LinkedIn) |
| HTTP | `node-fetch` v3 (`HttpClient`) |
| HTML parsing | `cheerio` v1 + `domhandler` |
| Logging | `pino` v9 |
| Validation | `zod` v4 |
| Error model | Custom `Result<T,E>` monad (no exceptions for expected failures) |
| Tests | Vitest v2 (per-package `vitest run`) |

Build config lives in `tsconfig.base.json` (target ES2022, `noUncheckedIndexedAccess`,
`noUnusedLocals`, `noUnusedParameters`, `exactOptionalPropertyTypes:false`).

---

## 3. Monorepo Layout & Responsibilities

```
packages/
├── config/          Env loading + zod validation (single source of truth for config)
├── core/            Domain entities, Result monad, typed errors, PORT interfaces (no impls)
├── agent/           OpenAI Agents SDK agents + prompts + Gemini provider config
├── tools/           Thin wrappers that call services/repos (no AI prompts inside)
├── application/     Workflow orchestration, services, DTOs (business logic)
├── infrastructure/  Prisma/SQLite, Redis, HTTP client, Playwright, all repositories, job sources
└── telegram/        GrammY bot, handlers, Markdown V2 formatting, process entry point
```

Dependency direction: `telegram → application → {agent, tools, infrastructure} → core`.
`core` depends on nothing. `config` depends on nothing internal.

### `packages/config`
- `src/env.ts` — `EnvSchema` (zod) walks up from CWD to find `.env`. Exposes `getEnv()`.
- **Env keys:** `TELEGRAM_BOT_TOKEN` (req), `GEMINI_API_KEY` (req), `DATABASE_URL`
  (default `file:./dev.db`), `REDIS_URL` (default `redis://localhost:6379`),
  `SERPAPI_API_KEY` (optional), `PLAYWRIGHT_HEADLESS` ("true"/"false"),
  `LOG_LEVEL`, `NODE_ENV`.
- `.env` is gitignored; there is **no `.env.example`** in the repo despite README saying `cp .env.example .env`.

### `packages/core` (foundation — no implementations)
- **`types/result.ts`** — `Result<T,E>` monad: `ok()`, `fail()`, `match`, `map`, `flatMap`, `mapErr`, `unwrap`, `unwrapOr`.
- **`errors/`** — three-tier errors:
  - `domain-error.ts`: `DomainError` (abstract) + `JobNotFoundError`, `InvalidJobDataError`, `UserNotFoundError`, `InvalidSalaryError`, `InvalidLocationError`, `PreferenceNotFoundError`.
  - `application-error.ts`: `ApplicationError` (abstract) + `DomainApplicationError`, `AgentExecutionError`, `WorkflowError`.
  - `infrastructure-error.ts`: `InfrastructureError` (abstract, has `retryable`) + `DatabaseError`, `RedisError` (retryable), `HttpError` (has `statusCode`), `ConfigurationError`.
- **`domain/`** — zod schemas + factory fns (all ids timestamp+random unless noted):
  - `job.ts` — `JobSchema` (`EmploymentType` enum: full-time/part-time/contract/temporary/internship/freelance), `createJob`.
  - `job-search-criteria.ts` — `JobSearchCriteriaSchema` (`createJobSearchCriteria`).
  - `job-ranking.ts` — `RankingFactors` (10 factors), `defaultRankingWeights`, `calculateRankingFactors`, `calculateOverallScore`. **This is the real ranking engine** (deterministic, not AI).
  - `user-profile.ts` — `UserProfileSchema` (`createUserProfile`). Fields: `skills`, `experience`, `preferredSalary` (SalaryRange), `preferredLocation` (Location), `preferredEmploymentType`, `preferredRemote`, `maxSearchDistance`, `visaSponsorship`, `language`, `companyPriorities`, `notificationEnabled`, `searchInterval`.
  - `location.ts` — `LocationSchema` (`city`, `state?`, `country` (2-char), `remote`, `lat/lng?`), `createLocation`.
  - `salary-range.ts` — `SalaryRangeSchema` (min/max/currency, min<=max), `createSalaryRange`.
  - `saved-search.ts`, `conversation-session.ts`, `usage-metric.ts`, `email.ts` — entities + factories.
  - `job-id.ts` — `createStableJobId` (sha256 of source+title+company+date+url → `${source}_${hash}`). Dedup key for job sources.
    Also `createJobDedupeKey` (source-**agnostic**: prefers normalized URL, falls back to title+company+date signature)
    and `dedupeJobs` (drops cross-source duplicates, preserves order) — used by `JobIngestionService`.
- **`ports/`** — interfaces (the contract layer): `IJobRepository`, `IUserRepository`, `ISavedSearchRepository`, `IConversationRepository`, `IUsageRepository`, `ICacheRepository`, `IHttpClient`, `IBrowserClient`, `IJobSource`, `ILogger`.

### `packages/agent`
- `src/model/gemini-provider.ts` — `configureGeminiProvider(apiKey, model?)`. Calls
  `setOpenAIAPI("chat_completions")` + `setDefaultModelProvider(new OpenAIProvider({baseURL: .../v1beta/openai/}))`.
- `src/agents/*.agent.ts` — factory fns returning `@openai/agents` `Agent` instances:
  `createPlannerAgent`, `createSearchAgent`, `createRankingAgent`, `createFormatterAgent`, `createProfileAgent`.
  Each wires a prompt module's `SYSTEM_PROMPT` + `OUTPUT_SCHEMA` (zod).
- `src/prompts/*.ts` — prompt definitions, each exports `SYSTEM_PROMPT`, `OUTPUT_SCHEMA`, `TOOLS_DESCRIPTION`:
  - `planner-prompt` — intent enum `search|profile|settings|help|unknown` + extracted criteria.
  - `search-prompt` — refines query + skills.
  - `ranking-prompt` — ranks jobs (NOT actually used in flow; see §10).
  - `formatter-prompt` — Telegram message formatting (NOT actually used; `markdown.formatter.ts` is manual).
  - `profile-prompt` — extracts profile fields + actions.

### `packages/tools`
Thin capability wrappers (no API calls, no prompts):
- `job-search.tool.ts` — `JobSearchTool.execute(criteria)` → delegates to `IJobRepository.search`, throws on `err`.
- `user-profile.tool.ts` — `UserProfileTool.getProfile/saveProfile` → `IUserRepository`.
- `salary.tool.ts` — `SalaryTool.calculateOverlap`, `normalizeToUsd` (static rates table).

### `packages/application`
Business logic. DTOs in `src/dto/` (`job-search.dto.ts`, `user-profile.dto.ts`).
- `services/job-search.service.ts` — `JobSearchService`. Holds `plannerAgent`. `searchJobs()`
  uses `JobSearchTool` + `UserProfileTool`, then ranks via core's `calculateRankingFactors`/
  `calculateOverallScore` (deterministic). `planSearchIntent()` runs the planner agent;
  on failure falls back to regex keyword extraction.
- `services/job-ingestion.service.ts` — `JobIngestionService.fetchAndPersist()` runs **all
  `IJobSource[]` concurrently** via `Promise.allSettled`, then **combines** results,
  **dedupes across sources** (`dedupeJobs` from core, source-agnostic key), and persists the
  unique set via `IJobRepository.saveMany`. Returns an `IngestionSummary` (`fetched`, `unique`,
  `inserted`, `failed`). Note: builds `JobSearchCriteria` with **hardcoded `country: "AE"`**.
  Individual source failures are isolated (logged, not aborting the batch).
- `services/conversation.service.ts` — session get-or-create + context update + 7-day cleanup.
- `services/saved-search.service.ts` — list/save/delete saved searches.
- `services/notification.service.ts` — `subscribe/unsubscribe` (only flips profile flags; **no scheduler/cron exists**).
- `services/user-profile.service.ts` — `UserProfileService.getProfile/updateProfile` (uses `UserProfileTool`). **Not instantiated anywhere in the live flow** (see §10).
- `services/workflow.service.ts` — `WorkflowService`, the orchestrator. Owns all sub-services.
  `handleUserMessage()` increments usage, gets/updates session, runs planner, and only
  acts on `search` intent (everything else → `help`). `handleStatus()` returns uptime + usage counts.

### `packages/infrastructure`
All I/O. Barrel in `src/index.ts`.
- `prisma/prisma.client.ts` — singleton `PrismaClient` (`getPrismaClient`, `disconnectPrisma`). `log: ["warn","error"]`.
- `prisma/schema.prisma` — SQLite schema. Tables: `User` (@@map users), `Job` (jobs), `SearchHistory` (search_histories), `SavedSearch` (saved_searches), `ConversationSession`, `UsageMetric`. **IMPORTANT:** repositories bypass Prisma's typed API and use **raw `$executeRawUnsafe` / `$queryRawUnsafe` SQL** — see §10 for column mismatches.
- `redis/redis.client.ts` — singleton `ioredis` (`getRedisClient`, `disconnectRedis`), lazy-connect with retry.
- `http/http.client.ts` — `HttpClient` wrapping `node-fetch`, `AbortSignal.timeout`, returns `Result`.
- `browser/playwright-browser-client.ts` — `PlaywrightBrowserClient` (`IBrowserClient`); launches headless chromium, `fetchPageHtml` waits for selector.
- `logger/pino.logger.ts` — `createLogger(level)` → pino writing to stdout (fd 1).
- `repositories/` — `PrismaJobRepository`, `PrismaUserRepository`, `PrismaSavedSearchRepository`, `PrismaConversationRepository`, `PrismaUsageRepository`, `RedisCacheRepository`. All implement core ports.
- `job-source/` — `IJobSource` implementations (see §5):
  - `serpapi-job-source.ts` — **SerpApiJobSource (DISABLED in entry point)**. Full GCC country mapping. `apply_options[0].link` used for apply URL (matches taste note).
  - `jobicy-source.ts` — Jobicy public remote-jobs API (HTTP).
  - `remoteok-source.ts` — RemoteOK API (HTTP).
  - `indeed-source.ts` — Indeed scrape via Playwright.
  - `linkedin-source.ts` — LinkedIn scrape via Playwright (maxResults 15, maxDetailFetches 5).

### `packages/telegram`
- `src/index.ts` — **Process entry point** (`main()`). Wires everything, starts bot, registers SIGINT/SIGTERM/uncaughtException → graceful shutdown (stops bot, closes browser, disconnects Prisma + Redis).
- `src/bot.ts` — `createBot()`. Registers commands + `message:text` + `callback_query:data` + `bot.catch`.
- `src/handlers/command.handler.ts` — `CommandHandler`: `/start` (welcome + inline keyboard), `/help`, `/profile`, `/saved`, `/subscribe` (freq keyboard), `/unsubscribe`, `/status`.
- `src/handlers/message.handler.ts` — `MessageHandler`: `handleMessage` (text → workflow), `handleCallbackQuery` (button actions: `cmd_*`, `sub:*`, `run_saved:<id>`).
- `src/formatting/markdown.formatter.ts` — **Manual** Telegram formatting (NOT the FormatterAgent). `escapeMarkdownV2`, `formatJobSearchResults(jobs, opts)` (compact single-page render, 10/page, score bar + Apply link, `Page x/y` footer), `buildResultsKeyboard(page, totalPages)` (Prev/Next `InlineKeyboard`), `formatProfileResponse`, `formatStatusResponse`.
- `src/middleware/error.middleware.ts` — `createErrorHandler` → logs + sends generic error reply.

---

## 4. Feature Inventory

| Feature | Where | Status |
|---|---|---|
| Natural-language search | `message.handler` → `workflow.handleUserMessage` → `jobSearchService.planSearchIntent` (PlannerAgent) | Wired |
| Command menu (`/start`,`/help`,`/profile`,`/saved`,`/subscribe`,`/unsubscribe`,`/status`) | `bot.ts` + `command.handler` | Wired |
| Multi-source job fetching (Jobicy, RemoteOK, Indeed, LinkedIn) | `job-ingestion.service` + `infrastructure/job-source` | Wired (SerpAPI disabled) |
| Deterministic 10-factor ranking | `core/job-ranking.ts` via `job-search.service` | Wired |
| Saved searches (name + persist + run via buttons) | `saved-search.service` + `/saved` + `run_saved:` callback | Wired |
| Subscriptions toggle (`/subscribe`,`/unsubscribe`) | `notification.service` | Flag-only — **no delivery/scheduler** |
| Usage stats (`/status`) | `workflow.handleStatus` + `usage.repository` | Wired |
| Conversation sessions (multi-turn context) | `conversation.service` | Wired (context stored, limited use) |
| Inline keyboards | `command.handler` / `message.handler` | Wired |
| Markdown V2 formatting + safe splitting/pagination | `markdown.formatter.ts` | Wired |
| Error taxonomy (rate-limit/network/agent/unknown) | `workflow.handleUserMessage` catch | Wired |
| Graceful shutdown | `telegram/index.ts` | Wired |
| Per-user rate limiting (Redis) | port/infra exist; **no enforcement wired** | Stub |
| Profile create/update (`UserProfileService`) | `application` | **Not called by any flow** |
| AI SearchAgent / RankingAgent / FormatterAgent / ProfileAgent | `agent` package | **Defined, not invoked** |

---

## 5. Job Sources (ports: `IJobSource`)

Each implements `search(criteria): Promise<Result<JobSourceResult, HttpError>>` and returns
`{ jobs, source }`. Jobs get a stable id via `createStableJobId`.

- **JobicySource** (HTTP) — `https://jobicy.com/api/v2/remote-jobs`. Free, remote-only, country→geo mapping.
- **RemoteOkSource** (HTTP) — `https://remoteok.com/api`. Free, remote-only. Parses salary/tags/skills.
- **IndeedSource** (Playwright) — scrapes indeed per-country domain (`ae.indeed.com` etc.). Cheerio parse of job cards.
- **LinkedInSource** (Playwright) — scrapes LinkedIn search; optionally fetches detail pages for descriptions (capped `maxDetailFetches`).
- **SerpApiJobSource** (HTTP) — `engine=google_jobs` aggregator (LinkedIn/Indeed/Bayt/Glassdoor). **Disabled** in `telegram/src/index.ts` (commented out; README says "too expensive at scale"). Has the only real GCC country map.

**To add a source:** implement `IJobSource`, add to the `jobSources` array in `telegram/src/index.ts`.

---

## 6. Data Flow (live path)

```
Telegram message
  → MessageHandler.handleMessage
  → WorkflowService.handleUserMessage
      • usageRepository.incrementSearches
      • conversationService.getOrCreate + updateContext
      • JobSearchService.planSearchIntent  (runs PlannerAgent; regex fallback)
      • if intent !== "search" → help message
      • optional "save this search as <name>" regex → savedSearchService.save
      • runSearch(plan):
          – JobIngestionService.fetchAndPersist  → runs jobSources **in parallel** (Promise.allSettled) → combines → dedupes across sources (`dedupeJobs`, source-agnostic key) → persists unique set via `IJobRepository.saveMany` (returns `IngestionSummary`)
          – JobSearchService.searchJobs          → JobSearchTool → jobRepository.search
                                                  → core ranking (calculateRankingFactors/Score)
  → formatJobSearchResults (markdown.formatter, 4096 split) → ctx.reply(s)
```

Commands (`/profile`,`/saved`,`/subscribe`,`/unsubscribe`,`/status`) call
`WorkflowService` sub-services directly via `CommandHandler`.

---

## 7. Database Schema (`packages/infrastructure/src/prisma/schema.prisma`)

SQLite. `DATABASE_URL` default `file:./dev.db` (created at repo root, not package dir).

- **User / `users`**: id, telegramChatId (unique), skills (JSON string), experience?,
  `preferred_salary`?, `preferred_loc_lat`?, `preferred_loc_lng`?, preferredRemote,
  `max_search_distance`, visaSponsorship, language, `company_priorities` (JSON),
  `notification_enabled`, `search_interval`, createdAt, updatedAt.
- **Job / `jobs`**: id (PK, stable), title, company, description, url, `location_city`,
  `location_country` (default "AE"), salary_min/max/currency, employment_type,
  skills (JSON), experience?, postedAt, source, `company_priority`, visa_sponsorship,
  language, remote, createdAt. Indexes on company, postedAt.
- **SearchHistory / `search_histories`**: id, user_id, query?, skills (JSON), location?,
  remote?, resultCount, createdAt. *(Model exists; not written by any repository code.)*
- **SavedSearch / `saved_searches`**: id, user_id, name, query?, skills (JSON), location?,
  remote?, chat_id?, createdAt. Unique(userId, name).
- **ConversationSession / `conversation_sessions`**: id, user_id, chat_id, context (JSON),
  lastMessageAt, turnCount, createdAt. Index(userId, chatId).
- **UsageMetric / `usage_metrics`**: id, user_id, date (YYYY-MM-DD), searches, createdAt. Unique(userId, date).

Migrations: `npx prisma db push --schema=packages/infrastructure/src/prisma/schema.prisma`
then `npx prisma generate`.

---

## 8. Conventions (from CONTRIBUTING.md — enforce on edits)

- Strict TS; **no `any`** (prefer `unknown` + narrowing); typed errors only (never generic `Error`).
- `Result<T,E>` for expected failures; throw only for programmer mistakes.
- Constructor dependency injection; no static state; composition over inheritance.
- Agents never call APIs directly (use tools); tools never contain prompts; services
  orchestrate and never hold prompts; **prompts live only in `packages/agent/prompts/`**.
- Each package has a single `src/index.ts` barrel. Naming: `SomethingService`,
  `SomethingRepository`, `SomethingTool`, `SomethingAgent`, `SomethingDto`.
- Every service/tool/repository/agent should have unit tests (Vitest). Mock externals at port boundaries.

---

## 9. Common Tasks

```bash
pnpm install                       # install workspace
pnpm -r build                     # tsc each package
pnpm -r test                      # vitest run per package
pnpm -r typecheck                 # tsc --noEmit per package
pnpm --filter @job-search-bot/telegram start   # run bot (tsx)
# DB
cd packages/infrastructure
npx prisma db push --schema=src/prisma/schema.prisma
npx prisma generate --schema=src/prisma/schema.prisma
```

**Add a command:** handler in `telegram/src/handlers/command.handler.ts` + register in `telegram/src/bot.ts`.
**Add a job source:** implement `IJobSource` in `infrastructure/src/job-source/`, export in `index.ts`, add to `jobSources` in `telegram/src/index.ts`.
**Add a DB field:** edit `schema.prisma` → update zod in `core/src/domain` → update repository mapper + raw SQL → `prisma generate` + `db push`.

---

## 10. Technical Reality & Known Gaps (read before refactoring)

These are deviations between the docs/intent and the actual code. They are the highest-risk areas for modification.

1. **Only the PlannerAgent is actually invoked.** `job-search.service.ts` calls
   `run(this.plannerAgent, ...)` and nothing else. `SearchAgent`, `RankingAgent`,
   `FormatterAgent`, and `ProfileAgent` are exported/defined but **never `run()`**.
   Ranking is done deterministically in `core/job-ranking.ts`; formatting is manual in
   `markdown.formatter.ts`. Don't assume the AI agents are doing work — they aren't.

2. **Profile creation/update is dead code.** `UserProfileService` is never instantiated
   in `WorkflowService` or `telegram/src/index.ts`. `workflow.handleUserMessage` only
   handles `search` intent; `profile`/`settings` intents return `help`. So `/profile`
   always hits the "no profile yet" fallback, and no command ever persists a profile.
   `preferredSalary` / `preferredLocation` therefore never populate.

3. **GCC location detection is effectively absent in the live path.** The README claims
   auto GCC mapping, but `job-ingestion.service.ts` hardcodes `country: "AE"` in the
   criteria, and the Planner's `OUTPUT_SCHEMA` only extracts a free-text `location`
   string (no country). The rich GCC map lives only in the **disabled** `SerpApiJobSource`.
   The active free sources (Jobicy/RemoteOK = remote/US; Indeed/LinkedIn default US) are
   not GCC-focused.

4. **Prisma repositories use raw SQL with column mismatches.** Repos bypass the typed
   client via `$executeRawUnsafe`/`$queryRawUnsafe`. Specific mismatches to fix on edit:
   - `PrismaUserRepository.save` inserts `preferred_remote`, `max_search_distance`(=field
     `maxSearchDistance`), `notification_enabled`(=field `notificationEnabled`),
     `search_interval`, `company_priorities` — but **never inserts `preferred_salary`**,
     even though the schema has that column and `UserProfile` has `preferredSalary`.
   - `mapToProfile` reads `record.maxSearchDist` (column is `max_search_distance`),
     `record.notifEnabled` (column is `notification_enabled`), and `record.preferredSalary`
     (column exists but is never written → always undefined). These reads will be `undefined`.
   - `PrismaJobRepository.mapToJob` reads both `locationCity`/`location_city` etc. (defensive
     fallback) — fine, but the save query uses explicit snake_case columns.

5. **Subscriptions have no delivery mechanism.** `NotificationService.subscribe` only sets
   `notificationEnabled=true` + `searchInterval`. There is **no cron/scheduler/loop** that
   sends daily/weekly alerts. `/status` and the bot start nothing of the kind.

6. **Rate limiting is unimplemented.** `ICacheRepository`/`RedisCacheRepository` exist and
   `WorkflowService` receives `cacheRepository`, but no throttle is applied. The
   "RATE_LIMITED"/"NETWORK_ERROR" branches in `workflow.handleUserMessage` only trigger on
   error message string matches, not real throttling.

7. **`SearchHistory` table is unused.** Schema defines it; no repository writes to it
   (usage is tracked via `UsageMetric` instead).

8. **SerpAPI is disabled** (`SerpApiJobSource` imported but commented out in `telegram/src/index.ts`).
   Re-enabling requires `SERPAPI_API_KEY` and uncommenting the source construction.

9. **`exactOptionalPropertyTypes` is false** in `tsconfig.base.json` (overrides the
   `true` intent) — optional props are loosely typed; be careful when tightening.

10. **Test coverage is partial.** Tests exist for `core` (`job-id.test.ts`) and
    `infrastructure` job sources (`indeed`, `linkedin`, `remoteok` + helpers). No tests for
    `application`, `agent`, `tools`, `telegram`, `config`.
tening.

10. **Test coverage is partial.** Tests exist for `core` (`job-id.test.ts`) and
    `infrastructure` job sources (`indeed`, `linkedin`, `remoteok` + helpers). No tests for
    `application`, `agent`, `tools`, `telegram`, `config`.

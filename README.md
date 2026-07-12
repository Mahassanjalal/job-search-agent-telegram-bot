# Job Search Agent Bot

**Multi-agent Telegram bot** for GCC job searching. Uses **Google Gemini** via the OpenAI Agents SDK, fetches live jobs from Google Jobs (LinkedIn, Indeed, Bayt.com, Glassdoor), and ranks them by your profile.

![Architecture](docs/architecture.png)

---

## Features

### Core
- **AI-powered intent parsing** — describe what you want in natural language. `"Find me React jobs in Dubai"` just works.
- **Real job data** — fetches from Google Jobs engine via SerpAPI, aggregating LinkedIn, Indeed, Bayt.com, Glassdoor, and more.
- **GCC-optimized location detection** — auto-detects UAE 🇦🇪, Saudi Arabia 🇸🇦, Qatar 🇶🇦, Kuwait 🇰🇼, Oman 🇴🇲, Bahrain 🇧🇭 from city or country input.
- **10-factor ranking engine** — skills match, experience, salary fit, location, remote, company priority, recency, employment type, visa sponsorship, language.

### Advanced

| Feature | Description |
|---|---|
| **📌 Saved Searches** | Name and persist searches. Run them anytime via inline buttons or `/saved`. Say *"Save this search as react roles"* after a search. |
| **🔔 Subscriptions** | `/subscribe` for daily or weekly job alerts. `/unsubscribe` to stop. |
| **📊 Usage Stats** | `/status` shows uptime, searches today/total, saved search count. |
| **🧠 Conversation Sessions** | Multi-turn context tracking. The bot remembers what you were searching for in previous messages. |
| **🔘 Inline Keyboards** | Welcome screen has quick-action buttons. Saved searches are tappable. |
| **💡 Smart Tips** | After results, the bot suggests saving the search. |
| **🎯 Error Taxonomy** | Rate-limit, network, agent, and unknown errors each get a user-friendly message. |
| **🛑 Graceful Shutdown** | Catches SIGINT/SIGTERM/uncaughtException, disconnects Prisma + Redis cleanly. |
| **⏱ Rate Limiting** | Per-user throttle infrastructure ready for Redis-backed enforcement. |

### Commands

```
/start       — Welcome screen with action buttons
/help        — Command reference
/profile     — View your skills, salary, location, notification settings
/saved       — List and run saved searches
/subscribe   — Get daily or weekly job alerts
/unsubscribe — Stop job alerts
/status      — Bot uptime, usage stats, health check
```

---

## Prerequisites

| Requirement | How to get |
|---|---|
| **Node.js** ≥ 20 | [nodejs.org](https://nodejs.org) |
| **pnpm** ≥ 10 | `npm i -g pnpm` |
| **Telegram Bot Token** | [@BotFather](https://t.me/BotFather) |
| **Google Gemini API key** | [aistudio.google.com](https://aistudio.google.com/apikey) |
| **SerpAPI key** (optional) | [serpapi.com](https://serpapi.com) — needed for live job fetching |

---

## Quick Start

```bash
# Clone and install
git clone <repo-url> job-search-bot
cd job-search-bot
pnpm install

# Build all packages
pnpm -r build

# Create and migrate the SQLite database
cd packages/infrastructure
npx prisma db push --schema=src/prisma/schema.prisma
cd ../..

# Configure environment
cp .env.example .env
# Edit .env — see Configuration below

# Start the bot
pnpm --filter @job-search-bot/telegram start
```

### Configuration

```env
TELEGRAM_BOT_TOKEN=1234567890:ABCdefGHIjklmNOPqrstUVWxyz
GEMINI_API_KEY=AIzaSy...

# Optional — without this the DB stays empty (no external job fetching)
SERPAPI_API_KEY=abc123...

# Optional defaults
DATABASE_URL=file:./dev.db
REDIS_URL=redis://localhost:6379
LOG_LEVEL=info
```

---

## How Jobs Are Sourced

The bot uses **SerpAPI's Google Jobs engine** (`engine=google_jobs`) which returns aggregated listings from:
- **LinkedIn** — professional network listings
- **Indeed** — major job board
- **Bayt.com** — #1 job portal in the Middle East
- **Glassdoor** — company reviews + jobs
- **Google for Jobs** partners

**GCC country detection** automatically maps city/region names to ISO codes:

| City / Region | Country Code |
|---|---|
| Dubai, Abu Dhabi, Sharjah | `AE` |
| Riyadh, Jeddah, Dammam, Khobar | `SA` |
| Doha | `QA` |
| Kuwait City, Kuwait | `KW` |
| Muscat, Oman | `OM` |
| Manama, Bahrain | `BH` |

### Data Flow

```
User Message
    │
    ▼
┌──────────────────────────────────────────────────┐
│  PlannerAgent (Gemini via OpenAI Agents SDK)      │
│  → Classifies intent (search / profile / help)    │
│  → Extracts skills, location, remote preference   │
└──────────────────────────────────────────────────┘
    │
    ▼
┌──────────────────────────────────────────────────┐
│  JobIngestionService                              │
│  → SerpApiJobSource.search()                      │
│  → SerpAPI Google Jobs API                        │
│  → Parses into Job entities                       │
│  → Saves to SQLite via PrismaJobRepository        │
└──────────────────────────────────────────────────┘
    │
    ▼
┌──────────────────────────────────────────────────┐
│  JobSearchService                                 │
│  → Reads from SQLite                              │
│  → Ranks by user profile (10 factors)             │
│  → Sorts by score descending                      │
└──────────────────────────────────────────────────┘
    │
    ▼
┌──────────────────────────────────────────────────┐
│  Markdown V2 Formatter                            │
│  → Telegram-safe message splitting at 4096 chars  │
│  → Visual score bars, pagination                  │
└──────────────────────────────────────────────────┘
    │
    ▼
  Telegram Reply
```

---

## Architecture

```
packages/
├── config/          Zod-validated environment schema
├── core/            Domain entities, Result<T,E> monad, typed errors, ports
├── agent/           OpenAI Agents SDK agents + prompts + Gemini provider
├── tools/           External capability wrappers (no API calls in agents)
├── application/     Workflow orchestration, ranking, ingestion, sessions
├── infrastructure/  Prisma/SQLite, Redis, HTTP client, all repositories
└── telegram/        GrammY bot, handlers, Markdown V2 formatting
```

**Clean Architecture flow:**

```
Telegram
    ↓
Application Layer  (orchestrates workflows)
    ↓
OpenAI Agents SDK  (agents reason with Gemini)
    ↓
Tools              (wrap services/repos)
    ↓
Repositories       (Prisma / Redis)
    ↓
Database           (SQLite)
```

---

## Developer Guide

### Prisma / Database

```bash
# Push schema changes
cd packages/infrastructure
npx prisma db push --schema=src/prisma/schema.prisma

# Regenerate client after schema changes
npx prisma generate --schema=src/prisma/schema.prisma

# Open SQLite browser
npx prisma studio --schema=src/prisma/schema.prisma
```

### Adding a New Job Source

```typescript
import { ok, fail, createJob } from "@job-search-bot/core";
import type { IJobSource, JobSourceResult, JobSearchCriteria } from "@job-search-bot/core";

export class CustomJobSource implements IJobSource {
  readonly name = "custom_board";
  async search(criteria: JobSearchCriteria) {
    // Call external API, parse to Job entities
    const jobs = []; // ... createJob(...)
    return ok({ jobs, source: this.name });
  }
}
```

Then register in `packages/telegram/src/index.ts`:

```typescript
const jobSources = [
  new SerpApiJobSource({ ... }),
  new CustomJobSource({ ... }),
];
```

### Adding a New Command

1. Add handler in `packages/telegram/src/handlers/command.handler.ts`
2. Register in `packages/telegram/src/bot.ts`: `bot.command("name", handler)`

### Testing

```bash
# All packages
pnpm -r test

# Single package
pnpm --filter @job-search-bot/core test -- --watch
```

### Adding Database Fields

1. Edit `packages/infrastructure/src/prisma/schema.prisma`
2. Update the zod schema in `packages/core/src/domain/`
3. Update repository mappers in `packages/infrastructure/src/repositories/`
4. Run `prisma generate` + `prisma db push`

### Error Handling

Use `Result<T, E>` instead of throwing:

```typescript
const result = await repo.findById(id);
if (result.ok) {
  // result.value is T
} else {
  // result.error is a typed DomainError / ApplicationError / InfrastructureError
}
```

### Code Conventions

| Rule | Detail |
|---|---|
| TypeScript strict | `strict: true`, `noUnusedLocals`, `noUncheckedIndexedAccess` |
| No `any` | Prefer `unknown` + narrowing |
| No generic `Error` | Use typed domain/application/infrastructure errors |
| Result monad | `ok(value)` / `fail(error)` for expected failures |
| Composition | Constructor DI, no static state |
| Prompts in `packages/agent/prompts/` | Each exports `SYSTEM_PROMPT` + `OUTPUT_SCHEMA` |

---

## Dependencies

| Package | Purpose |
|---|---|
| `@openai/agents` | Multi-agent orchestration (runs on Gemini via OpenAI-compatible endpoint) |
| `grammy` | Telegram Bot framework |
| `@prisma/client` + SQLite | Local database |
| `ioredis` | Redis caching (optional) |
| `pino` | Structured logging |
| `zod` | Runtime validation |
| `dotenv` | Environment loading |
| `node-fetch` | HTTP client |

---

## Ranking

Jobs scored on 10 weighted dimensions:

| Factor | Weight | Description |
|---|---|---|
| Skills match | 25% | Overlap between job requirements and user skills |
| Experience | 15% | Seniority level alignment |
| Salary fit | 15% | Salary range overlap |
| Location fit | 10% | City/country proximity |
| Company priority | 10% | User's preferred companies |
| Remote fit | 5% | Remote work preference match |
| Recency | 5% | How recently posted |
| Employment type | 5% | Full-time, contract, etc. |
| Visa sponsorship | 5% | Sponsorship availability |
| Language | 5% | Job language vs user language |

---

## License

MIT

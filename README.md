# Job Search Agent Telegram Bot

An AI-assisted Telegram job-search application built with TypeScript, pnpm workspaces, the OpenAI Agents SDK, Gemini's OpenAI-compatible endpoint, Prisma/SQLite, Redis, Playwright and multiple job sources.

## Capabilities

- Natural-language search intent parsing with a structured planner.
- Job collection from Google Jobs via SerpAPI (optional), Jobicy, Remote OK, Indeed and LinkedIn public job pages.
- Job normalization, deduplication and persistence.
- Heuristic extraction of skills, seniority and explicit visa-sponsorship signals.
- Deterministic, explainable ranking against a candidate profile.
- Saved searches, conversation context, usage tracking and Telegram pagination.
- Daily/weekly Telegram alerts with notification deduplication.
- Graceful shutdown and basic per-user message throttling.

## Architecture

Telegram -> Workflow Services -> Planner Agent

Job Ingestion -> Sources -> Normalize -> Deduplicate -> Prisma

Job Search -> Database Filters -> Deterministic Ranking

Notification Scheduler -> Redis Deduplication -> Telegram

The LLM is used for intent parsing. Ranking and business rules remain deterministic.

## Requirements

- Node.js 20+
- pnpm 10+
- Telegram Bot token
- Gemini API key
- Redis
- SerpAPI key (optional)
- Chromium dependencies for browser-backed sources

## Local setup

1. Copy .env.example to .env and configure credentials.
2. Create the SQLite data directory: mkdir -p packages/infrastructure/src/prisma/data
3. Install dependencies: pnpm install --frozen-lockfile
4. Generate Prisma Client: pnpm --filter @job-search-bot/infrastructure exec prisma generate --schema=src/prisma/schema.prisma
5. Apply schema: pnpm --filter @job-search-bot/infrastructure exec prisma db push --schema=src/prisma/schema.prisma
6. Install Chromium: pnpm --filter @job-search-bot/infrastructure exec playwright install chromium
7. Start: pnpm --filter @job-search-bot/telegram start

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

Example: Find senior Node.js and Angular jobs in Riyadh.

## Quality checks

Run pnpm lint, pnpm typecheck, pnpm test and pnpm build. GitHub Actions runs type-checking, tests and builds on pushes and pull requests.

## Operational limitations

- The scheduler runs inside the Telegram process. Run one replica only; use a durable queue and distributed lock before scaling horizontally.
- Redis is currently used for notification deduplication, not as a durable job queue.
- Public job-board HTML and anti-bot controls can break browser-backed sources. Prefer official APIs/feeds where available.
- Visa sponsorship extraction is heuristic. Unknown is not proof of sponsorship; verify with employers.
- Salary currencies are not converted. Salary comparisons only apply when currencies match.
- Some sources expose partial descriptions, reducing skill and seniority extraction quality.
- Ranking is a heuristic, not a probability of getting an interview. Validate weights against labeled outcomes.
- SQLite is intended for a single-instance deployment. Consider PostgreSQL for higher volume or multiple replicas.

## Security and privacy

Never commit .env, API keys, tokens, local databases or logs. Avoid logging raw user messages, CVs, profile contents or application data. Apply retention and deletion policies before processing personal CVs.

## License

MIT

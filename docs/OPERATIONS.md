# Operations and release checklist

## Required services
- Telegram Bot API access
- Gemini API access
- Redis
- Persistent storage for SQLite in the single-instance deployment

## Startup checks
1. Verify environment variables.
2. Verify Redis connectivity.
3. Verify the SQLite volume is writable.
4. Verify Prisma Client generation.
5. Verify Chromium is installed when browser-backed sources are enabled.

## Scheduling
Daily/weekly notifications are polled by the Telegram process once per minute. Deploy one replica only. For horizontal scaling, move notifications to a dedicated worker with a durable queue and distributed lock.

## Monitoring
Track source success/failure counts, fetched/unique/inserted jobs, job freshness, scheduler lag, notification failures, Redis connectivity and Telegram API errors. Alert when every configured source fails.

## Data and schema
Back up SQLite before deploying schema changes. Prisma db push is used for this single-instance setup; it is not a substitute for reviewed migrations in a PostgreSQL production deployment. Never use --accept-data-loss in unattended deployment.

## Known limitations
- Currency conversion is not implemented.
- Sponsorship extraction is heuristic and must be verified.
- Public job-board scraping can be blocked or break after markup changes.
- The in-process scheduler is not a distributed queue.
- Ranking weights need evaluation against labeled outcomes.

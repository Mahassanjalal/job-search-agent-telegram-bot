# Deploying on Railway

This application is currently a **single-instance Telegram polling bot backed by SQLite**. Deploy exactly one replica. The bot process runs the subscription scheduler and a supervised notification-worker child process delivers from the same durable SQLite outbox. Multiple bot replicas would duplicate scheduling and are not supported.

## 1. Deploy from GitHub

1. Create a Railway service from this repository.
2. Select the repository's Dockerfile as the builder.
3. Attach a persistent volume mounted at `/data`.
4. Set the variables listed below.
5. Deploy and inspect startup logs before enabling alerts.

The Docker startup script runs `prisma migrate deploy` and starts the bot and notification worker under the process supervisor. The image runs as the non-root `node` user, uses `/data/jobs.db`, and exposes internal health/metrics endpoints on ports 8080 (bot) and 8081 (worker). It does not run `prisma db push` and never uses `--accept-data-loss`.

## 2. Environment variables

| Variable | Required | Description |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | Yes | Token from @BotFather |
| `GEMINI_API_KEY` | Yes | Gemini API key |
| `DATABASE_URL` | Yes | Set to `file:/data/jobs.db` for the Railway volume |
| `REDIS_URL` | Recommended | Reachable Redis URL used for cache/deduplication |
| `SERPAPI_API_KEY` | No | Enables the SerpAPI job source |
| `PLAYWRIGHT_HEADLESS` | No | Keep `true` in production |
| `LOG_LEVEL` | No | `info` is the normal production level |
| `NODE_ENV` | No | Set to `production` |
| `HEALTH_PORT` | No | Bot liveness/readiness/metrics port; default 8080 |
| `WORKER_HEALTH_PORT` | No | Worker liveness/readiness/metrics port; default 8081 |
| `RETENTION_*_DAYS` | No | Configurable retention windows; see `.env.example` |

Never put secrets in Docker build arguments, committed files, or image layers. Set them through Railway's encrypted service variables.

## 3. Database migration and existing data

For a brand-new volume, `prisma migrate deploy` creates the schema from committed migration files.

For a volume that already contains a database created by the old `prisma db push` flow, do not let the initial migration execute against existing tables. Stop the service, back up the database, and follow [the one-time baseline procedure](DATA_MIGRATIONS.md). After baseline, the normal container startup can safely apply future migrations.

Do not use `prisma db push` or `--accept-data-loss` in production. SQLite rollback is restore-from-backup; take and verify backups before every release.

## 4. Runtime constraints

- Keep the service at one replica. SQLite and the in-process scheduler are single-instance constraints; the worker is supervised in the same container.
- Keep the volume mounted at `/data` and use `DATABASE_URL=file:/data/jobs.db`.
- Configure Redis as a real reachable service; `localhost` inside Railway is not a managed Redis instance.
- Browser-backed job sources require Chromium, installed by the runtime Docker stage.
- Public HTML scraping can fail when provider markup or access policies change. Source failure must not be interpreted as proof that no jobs exist.

## 5. Deployment verification

After deploy:

1. Confirm migration logs report success.
2. Confirm the Telegram bot starts and responds to `/start` and `/status`.
3. Run a small search and verify source success/failure logs.
4. Restart/redeploy and confirm profiles and saved searches persist.
5. Subscribe a test account, confirm delivery, then unsubscribe.
6. Confirm the service is configured with one replica.

## 6. Before enabling horizontal scaling

Do not increase replica count until recurring notifications have been moved to a dedicated worker backed by durable queue/outbox semantics, atomic notification claims, idempotency keys and retry/dead-letter handling. Move persistence to PostgreSQL and verify all repository SQL is portable before multi-replica operation.

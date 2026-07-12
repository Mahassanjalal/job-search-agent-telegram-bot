# Deploying on Railway

This guide covers deploying the Job Search Agent Telegram bot to [Railway](https://railway.com).

## Why a Dockerfile (not Nixpacks)

The app uses **Playwright** to scrape Indeed/LinkedIn. Playwright needs a Chromium
binary **and** system libraries (libnss3, libatk, etc.). Railway's default Nixpacks
build does **not** install those automatically, so the bot would crash at runtime.
A Dockerfile gives us full control to `apt-get install` the deps and `playwright install`
the browser. So we deploy as a Docker image.

## 1. Add a Dockerfile

Create `Dockerfile` at the repo root:

```dockerfile
# ---- Build stage ----
FROM node:20-slim AS build

WORKDIR /app

# pnpm via corepack
RUN corepack enable && corepack prepare pnpm@10.14.0 --activate

# Install deps (lockfile + workspace manifests only; full source is already in ./packages)
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY packages ./packages

RUN pnpm install --frozen-lockfile

# Build every package and generate the Prisma client.
# (Do NOT run `prisma db push` here — there's no database at build time.
#  The schema is pushed at container startup against the mounted volume.)
RUN pnpm -r build \
 && pnpm --filter @job-search-bot/infrastructure exec prisma generate

# ---- Runtime stage ----
FROM node:20-slim AS runtime

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates fonts-liberation libnss3 libatk1.0-0 libatk-bridge2.0-0 \
    libcups2 libdrm2 libxkbcommon0 libxcomposite1 libxdamage1 libxfixes3 \
    libxrandr2 libgbm1 libasound2 libpango-1.0-0 libcairo2 libatspi2.0-0 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

RUN corepack enable && corepack prepare pnpm@10.14.0 --activate

# Copy built app + node_modules
COPY --from=build /app /app

# Chromium lives outside /app by default, so install it in THIS stage.
RUN pnpm --filter @job-search-bot/infrastructure exec playwright install chromium

ENV NODE_ENV=production
ENV PLAYWRIGHT_HEADLESS=true

# Ensure the SQLite schema exists on the mounted volume, then start the bot.
RUN printf '#!/bin/sh\nset -e\npnpm --filter @job-search-bot/infrastructure exec prisma db push --skip-generate --accept-data-loss\npnpm --filter @job-search-bot/telegram start\n' > /app/start.sh \
 && chmod +x /app/start.sh

CMD ["/app/start.sh"]
```

Notes:
- `prisma db push` is run at **container startup** (`start.sh`), not at build time — there
  is no database available during the build, and the schema must be applied to the
  mounted volume (see §5) so data survives redeploys.
- Playwright's Chromium is installed in the `runtime` stage (cached under
  `/root/.cache/ms-playwright`, outside `/app`), so it's present where the bot actually runs.
- No `EXPOSE` is needed — the bot is not an HTTP server.

## 2. Add `.dockerignore`

Create `.dockerignore` at the repo root so the image stays small and avoids stale builds:

```
node_modules
**/node_modules
dist
**/dist
.git
.env
*.log
coverage
```

## 3. Deploy on Railway

1. Go to Railway → **New Project** → **Deploy from GitHub repo**.
2. Select this repository.
3. Railway auto-detects the `Dockerfile` and builds it. (If it tries Nixpacks instead,
   set the service's **Build** → **Dockerfile** explicitly.)
4. Add the **Start Command** if not picked up:
   `pnpm --filter @job-search-bot/telegram start`
5. Set **Healthcheck** to off (the bot is not an HTTP server, so there's no port to probe).
   Railway will keep the process running as long as it doesn't exit.

## 4. Environment Variables

Set these in Railway → service → **Variables**:

| Variable | Required | Notes |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | ✅ | From @BotFather |
| `GEMINI_API_KEY` | ✅ | From aistudio.google.com |
| `SERPAPI_API_KEY` | ⬜ | Optional — SerpAPI source is disabled by default |
| `DATABASE_URL` | ⬜ | Default `file:./dev.db` (ephemeral — see below) |
| `REDIS_URL` | ⬜ | Default `redis://localhost:6379`. See Redis caveat below |
| `PLAYWRIGHT_HEADLESS` | ⬜ | Leave as `true` (default) on Railway |
| `LOG_LEVEL` | ⬜ | `info` is fine; use `debug` for troubleshooting |
| `NODE_ENV` | ⬜ | Set to `production` |

## 5. Persisting the SQLite database (IMPORTANT)

Railway's filesystem is **ephemeral** — every deploy resets files written to the image.
A default `DATABASE_URL=file:./dev.db` means your saved searches, usage stats, and any
saved profiles vanish on each redeploy.

Two options:

**Option A — Railway Volume (keep SQLite, matches current design):**
1. In Railway → service → **Volumes**, create a volume mounted at `/data`.
2. Set `DATABASE_URL=file:/data/dev.db`.
3. Add a one-time `prisma db push` after first deploy, or bake it into the Dockerfile
   (already done above with `prisma db push` at build time — but volume data is separate
   from the image, so the first run against the new volume needs the schema).

   Simplest: add a small startup step. Change the Dockerfile `CMD` to a script that
   ensures the schema exists, then starts:

   ```dockerfile
   # at end of runtime stage
   RUN printf '#!/bin/sh\nset -e\npnpm --filter @job-search-bot/infrastructure exec prisma db push --skip-generate --accept-data-loss\npnpm --filter @job-search-bot/telegram start\n' > /app/start.sh && chmod +x /app/start.sh
   CMD ["/app/start.sh"]
   ```

   (The `--accept-data-loss` is safe here because the schema is the only thing created.)

**Option B — Switch to Postgres (more robust):**
Railway offers a managed Postgres add-on. Change `DATABASE_URL` to the provided
`postgresql://...` and update `prisma/schema.prisma` datasource to `provider = "postgresql"`.
No code changes needed elsewhere — the repos run raw SQL that is mostly SQLite-compatible,
but you'd need to swap `INSERT OR REPLACE` / `INSERT OR IGNORE` for Postgres `ON CONFLICT`
syntax. Prefer Option A unless you need scale.

## 6. Redis caveat

`RedisCacheRepository` connects in its constructor, so at startup the app tries to reach
`REDIS_URL` even though the cache is never actually used in the live flow. To avoid
connection-error noise:
- Either add Railway's **Redis** add-on and set `REDIS_URL` to it, or
- Leave `REDIS_URL` unset (defaults to `localhost:6379`); ioredis logs errors but the bot
  keeps running. Rate limiting stays unimplemented either way (see AGENTS.md §10.6).

## 7. Verify

After deploy, open the bot in Telegram and send `/start`, then a search like
`Find me React jobs in Dubai`. Watch Railway **Logs** for:
- `Bot started` with the bot username
- Any `Prisma` or `Playwright` errors (means build-stage browser install failed)
- `/status` should return uptime + search counts

## Quick reference

```bash
# Build/test the image locally before pushing
docker build -t job-search-bot .

# Run locally with env
docker run --env-file .env -p 3000:3000 job-search-bot
```

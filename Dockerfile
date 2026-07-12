# ---- Build stage ----
FROM node:20-slim AS build

WORKDIR /app

# pnpm via corepack
RUN corepack enable && corepack prepare pnpm@10.14.0 --activate

# Install deps (lockfile + workspace manifests only; full source is already in ./packages).
# tsconfig.base.json MUST be copied too — every package's tsconfig extends it; without
# it, tsc falls back to defaults (esModuleInterop off) and fails on dotenv/zod imports.
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json tsconfig.base.json ./
COPY packages ./packages

RUN pnpm install --frozen-lockfile

# Generate the Prisma client BEFORE building, so the infrastructure package's
# tsc compilation has the generated @prisma/client types available.
# (Do NOT run `prisma db push` here — there's no database at build time.
#  The schema is pushed at container startup against the mounted volume.
#  --schema is required because the schema is not at Prisma's default location.)
RUN pnpm --filter @job-search-bot/infrastructure exec prisma generate \
    --schema=packages/infrastructure/src/prisma/schema.prisma \
 && pnpm -r build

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
RUN printf '#!/bin/sh\nset -e\npnpm --filter @job-search-bot/infrastructure exec prisma db push --skip-generate --accept-data-loss --schema=packages/infrastructure/src/prisma/schema.prisma\npnpm --filter @job-search-bot/telegram start\n' > /app/start.sh \
 && chmod +x /app/start.sh

CMD ["/app/start.sh"]

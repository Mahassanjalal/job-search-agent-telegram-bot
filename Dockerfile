# ---- Build stage ----
FROM node:20-slim AS build

WORKDIR /app

# Install OpenSSL in the build stage so Prisma detects the right engine at generate
# time (node:20-slim ships no openssl, which makes Prisma default to openssl-1.1.x
# and fail to load its query engine). The runtime image also installs openssl 3.0,
# so the engine generated here matches what runs later.
RUN apt-get update && apt-get install -y --no-install-recommends openssl \
 && rm -rf /var/lib/apt/lists/*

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
#  --schema MUST be absolute: `pnpm --filter ... exec` runs from the package dir
#  (packages/infrastructure), so a relative path would wrongly resolve under that
#  directory and never find the schema.)
RUN pnpm --filter @job-search-bot/infrastructure exec prisma generate \
    --schema=/app/packages/infrastructure/src/prisma/schema.prisma \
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
# --schema is absolute for the same reason as the build stage.
RUN printf '#!/bin/sh\nset -e\nmkdir -p /app/packages/infrastructure/src/prisma/data\npnpm --filter @job-search-bot/infrastructure exec prisma db push --skip-generate  --schema=/app/packages/infrastructure/src/prisma/schema.prisma\npnpm --filter @job-search-bot/telegram start\n' > /app/start.sh \
 && chmod +x /app/start.sh

CMD ["/app/start.sh"]

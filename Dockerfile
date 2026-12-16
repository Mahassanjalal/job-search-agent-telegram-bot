# ---- Build stage ----
FROM node:20-slim AS build

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends openssl \
 && rm -rf /var/lib/apt/lists/*

RUN corepack enable && corepack prepare pnpm@10.14.0 --activate

COPY pnpm-workspace.yaml pnpm-lock.yaml package.json tsconfig.base.json ./
COPY packages ./packages

RUN pnpm install --frozen-lockfile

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
COPY --from=build /app /app

RUN pnpm --filter @job-search-bot/infrastructure exec playwright install chromium

ENV NODE_ENV=production
ENV PLAYWRIGHT_HEADLESS=true

# Apply only reviewed, checked-in migrations. Never mutate production schemas with db push.
# For an existing SQLite deployment, baseline the initial migration once before upgrading:
# see docs/DATA_MIGRATIONS.md.
RUN printf '#!/bin/sh\nset -eu\nmkdir -p /app/packages/infrastructure/src/prisma/data /data\npnpm --filter @job-search-bot/infrastructure db:deploy\nexec pnpm --filter @job-search-bot/telegram start:all\n' > /app/start.sh \
 && chmod +x /app/start.sh

CMD ["/app/start.sh"]

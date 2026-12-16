# ---- Build stage ----
FROM node:20-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
RUN corepack enable && corepack prepare pnpm@10.14.0 --activate
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json tsconfig.base.json ./
COPY packages ./packages
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @job-search-bot/infrastructure exec prisma generate --schema=/app/packages/infrastructure/src/prisma/schema.prisma && pnpm -r build

# ---- Runtime stage ----
FROM node:20-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates fonts-liberation libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 libxkbcommon0 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2 libpango-1.0-0 libcairo2 libatspi2.0-0 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.14.0 --activate
COPY --from=build /app /app

# Install browsers in a shared, non-root-readable location.
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN PLAYWRIGHT_BROWSERS_PATH=/ms-playwright pnpm --filter @job-search-bot/infrastructure exec playwright install chromium

ENV NODE_ENV=production
ENV PLAYWRIGHT_HEADLESS=true
ENV DATABASE_URL=file:/data/jobs.db
RUN mkdir -p /data /app/packages/infrastructure/src/prisma/data \
 && printf '#!/bin/sh\nset -eu\nmkdir -p /data /app/packages/infrastructure/src/prisma/data\npnpm --filter @job-search-bot/infrastructure db:deploy\nexec pnpm --filter @job-search-bot/telegram start:all\n' > /app/start.sh \
 && chmod +x /app/start.sh \
 && chown -R node:node /app /data /ms-playwright

USER node
EXPOSE 8080 8081
HEALTHCHECK --interval=30s --timeout=5s --start-period=45s --retries=3 CMD node -e "fetch('http://127.0.0.1:8080/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["/app/start.sh"]

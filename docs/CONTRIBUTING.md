# Contributing

## Development Setup

```bash
pnpm install
pnpm -r build
cd packages/infrastructure
npx prisma db push --schema=src/prisma/schema.prisma
cd ../..
```

## Code Style

- **Strict TypeScript** — `strict: true`, `noUnusedLocals`, `noUnusedParameters`, `noUncheckedIndexedAccess`
- **No `any`** — prefer `unknown` + narrowing. Exceptions only for raw DB row types in repositories
- **No generic `Error`** — always use typed domain/application/infrastructure errors
- **`Result<T, E>` over throws** — use `ok()`/`fail()` for expected failure paths. Throw only for programmer mistakes
- **Composition over inheritance** — inject dependencies via constructor, no static state
- **Modular exports** — each package has a single `src/index.ts` barrel

## Package Conventions

- **Services**: `SomethingService` — business logic, wire agents + tools
- **Repositories**: `SomethingRepository` — data access, implement port interfaces
- **Tools**: `SomethingTool` — external capability wrappers (no direct API calls in agents)
- **Agents**: `SomethingAgent` — `@openai/agents` Agent instances
- **DTOs**: `SomethingDto` — zod schemas for API boundaries
- **Prompts**: `something-prompt.ts` — exports `SYSTEM_PROMPT`, `OUTPUT_SCHEMA`

## Adding a Feature

1. **Port** — Define interface in `packages/core/src/ports/`
2. **Infrastructure** — Implement in `packages/infrastructure/src/`
3. **Agent** — Add prompt + agent if AI reasoning is needed
4. **Application** — Wire in service, add DTOs
5. **Telegram** — Add handler, register in bot
6. **Test** — Unit test each layer independently

## Architecture Rules

```
Telegram → Application → Agents → Tools → Repositories → Database
```

- **Telegram** has zero business logic. Handlers call services.
- **Agents** never access APIs directly. They use tools.
- **Tools** never contain AI prompts. They call services/repos.
- **Services** orchestrate, never contain prompts.
- **Prompts** live only in `packages/agent/prompts/`.

## Testing

- **Vitest** — each package runs `vitest run`
- **Unit tests** for every service, tool, repository, and agent
- Mock external APIs (SerpAPI, Redis, Prisma) at the port boundary
- Test ranking logic with known inputs and expected scores

```bash
pnpm --filter @job-search-bot/core test -- --watch
```

## Database Changes

```bash
cd packages/infrastructure
npx prisma generate --schema=src/prisma/schema.prisma
npx prisma db push --schema=src/prisma/schema.prisma
```

After schema changes, update:
1. The entity zod schema in `packages/core/src/domain/`
2. The repository mapper methods
3. The Prisma model in `schema.prisma`

## Git

- Use conventional commits: `feat:`, `fix:`, `chore:`, `refactor:`, `docs:`
- Keep PRs focused on a single concern
- Run `pnpm -r build` and `pnpm -r test` before pushing

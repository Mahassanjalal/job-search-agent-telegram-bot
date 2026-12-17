# Database migrations and SQLite baseline

## New installations

The schema is managed by Prisma Migrate. Do not use `prisma db push` in production.

```bash
mkdir -p packages/infrastructure/src/prisma/data
pnpm install --frozen-lockfile
pnpm --filter @job-search-bot/infrastructure exec prisma generate --schema=src/prisma/schema.prisma
pnpm --filter @job-search-bot/infrastructure exec prisma migrate deploy --schema=src/prisma/schema.prisma
```

The checked-in migration `20261216000000_initial_schema` creates the current SQLite schema.

## Existing SQLite installations (one-time baseline)

The initial migration represents the schema that already exists in installations created with the previous `prisma db push` workflow. **Do not execute the initial migration SQL against an already populated database.** Back up the database first and mark the baseline as applied.

1. Stop the bot and all workers. Take a consistent backup of the SQLite file.
2. Confirm that the existing database contains all six current tables: `users`, `jobs`, `search_histories`, `saved_searches`, `conversation_sessions`, and `usage_metrics`.
3. Point `DATABASE_URL` at that exact database file.
4. Run the baseline command once:

   ```bash
   pnpm --filter @job-search-bot/infrastructure exec prisma migrate resolve \
     --applied 20261216000000_initial_schema \
     --schema=src/prisma/schema.prisma
   ```

5. Then run `prisma migrate deploy` as shown above. It will apply only migrations added after the baseline.
6. Start the bot and verify profile, saved-search, usage and job reads before deleting the backup.

If any expected table is absent, **stop**. Do not baseline a partial schema; restore from backup or reconcile the schema deliberately before proceeding. Never use `--accept-data-loss` as an automated recovery mechanism.

## Rollback

Prisma Migrate does not automatically reverse SQL migrations. Before each release:
- Take and verify a database backup.
- Review the SQL migration and its compatibility with the currently deployed application.
- Prefer expand/contract changes: add nullable/defaulted fields first, deploy compatible code, backfill, then remove obsolete fields in a later release.
- For SQLite, rollback is normally restore-from-backup. Test the restore procedure before relying on it.

## Local development

Use `prisma migrate dev` to create a new migration after changing `schema.prisma`. Commit both the schema and generated migration SQL. Do not commit local database files.

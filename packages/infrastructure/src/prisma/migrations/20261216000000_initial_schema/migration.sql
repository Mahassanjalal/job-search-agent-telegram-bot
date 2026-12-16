-- Baseline schema matching the Prisma models at the time migrations were introduced.
-- Existing installations must baseline this migration before running migrate deploy;
-- see docs/DATA_MIGRATIONS.md. Do not run this SQL directly against an existing database.

CREATE TABLE "users" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "telegram_chat_id" TEXT NOT NULL,
  "skills" TEXT NOT NULL DEFAULT '[]',
  "experience" TEXT,
  "preferred_salary" TEXT,
  "preferred_location" TEXT,
  "preferred_employment_type" TEXT,
  "preferred_remote" BOOLEAN NOT NULL DEFAULT false,
  "max_search_distance" REAL NOT NULL DEFAULT 50,
  "visa_sponsorship" BOOLEAN NOT NULL DEFAULT false,
  "language" TEXT NOT NULL DEFAULT 'en',
  "company_priorities" TEXT NOT NULL DEFAULT '[]',
  "notification_enabled" BOOLEAN NOT NULL DEFAULT false,
  "search_interval" TEXT NOT NULL DEFAULT 'manual',
  "last_notification_at" DATETIME,
  "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" DATETIME NOT NULL
);
CREATE UNIQUE INDEX "users_telegram_chat_id_key" ON "users"("telegram_chat_id");

CREATE TABLE "jobs" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "title" TEXT NOT NULL,
  "company" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "url" TEXT NOT NULL,
  "location_city" TEXT NOT NULL,
  "location_country" TEXT NOT NULL DEFAULT 'ZZ',
  "salary_min" REAL,
  "salary_max" REAL,
  "salary_currency" TEXT,
  "employment_type" TEXT NOT NULL DEFAULT 'full-time',
  "skills" TEXT NOT NULL DEFAULT '[]',
  "experience" TEXT,
  "posted_at" DATETIME NOT NULL,
  "source" TEXT NOT NULL,
  "company_priority" INTEGER NOT NULL DEFAULT 0,
  "visa_sponsorship" BOOLEAN NOT NULL DEFAULT false,
  "visa_sponsorship_status" TEXT NOT NULL DEFAULT 'unknown',
  "language" TEXT NOT NULL DEFAULT 'en',
  "remote" BOOLEAN NOT NULL DEFAULT false,
  "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "jobs_company_idx" ON "jobs"("company");
CREATE INDEX "jobs_posted_at_idx" ON "jobs"("posted_at");
CREATE INDEX "jobs_location_country_remote_idx" ON "jobs"("location_country", "remote");
CREATE INDEX "jobs_employment_type_idx" ON "jobs"("employment_type");

CREATE TABLE "search_histories" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "user_id" TEXT NOT NULL,
  "query" TEXT,
  "skills" TEXT NOT NULL DEFAULT '[]',
  "location" TEXT,
  "remote" BOOLEAN,
  "result_count" INTEGER NOT NULL,
  "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "search_histories_user_id_idx" ON "search_histories"("user_id");

CREATE TABLE "saved_searches" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "user_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "query" TEXT,
  "skills" TEXT NOT NULL DEFAULT '[]',
  "location" TEXT,
  "remote" BOOLEAN,
  "chat_id" TEXT,
  "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "saved_searches_user_id_name_key" ON "saved_searches"("user_id", "name");

CREATE TABLE "conversation_sessions" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "user_id" TEXT NOT NULL,
  "chat_id" TEXT NOT NULL,
  "context" TEXT NOT NULL DEFAULT '{}',
  "last_message_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "turn_count" INTEGER NOT NULL DEFAULT 0,
  "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "conversation_sessions_user_id_chat_id_idx" ON "conversation_sessions"("user_id", "chat_id");

CREATE TABLE "usage_metrics" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "user_id" TEXT NOT NULL,
  "date" TEXT NOT NULL,
  "searches" INTEGER NOT NULL DEFAULT 0,
  "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "usage_metrics_user_id_date_key" ON "usage_metrics"("user_id", "date");

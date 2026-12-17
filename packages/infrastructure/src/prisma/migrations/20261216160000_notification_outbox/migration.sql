-- Durable notification outbox. Existing user/job data is untouched.
CREATE TABLE "notification_outbox" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "idempotency_key" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "chat_id" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "available_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "locked_at" DATETIME,
  "lock_token" TEXT,
  "last_error" TEXT,
  "sent_at" DATETIME,
  "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" DATETIME NOT NULL
);
CREATE UNIQUE INDEX "notification_outbox_idempotency_key_key"
  ON "notification_outbox"("idempotency_key");
CREATE INDEX "notification_outbox_status_available_at_idx"
  ON "notification_outbox"("status", "available_at");
CREATE INDEX "notification_outbox_status_locked_at_idx"
  ON "notification_outbox"("status", "locked_at");
CREATE INDEX "notification_outbox_user_id_created_at_idx"
  ON "notification_outbox"("user_id", "created_at");

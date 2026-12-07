-- 僅適用於已備份、驗證還原且停止寫入的本機開發 SQLite。
-- 呼叫端必須在任何錯誤時立即停止並執行 ROLLBACK。
PRAGMA foreign_keys = ON;

BEGIN IMMEDIATE;

CREATE TABLE "AuditWebhookReceipt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "provider" TEXT NOT NULL,
    "receivedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "AuditWebhookReceipt_provider_receivedAt_idx"
ON "AuditWebhookReceipt" ("provider", "receivedAt");

ALTER TABLE "Encounter"
ADD COLUMN "appointmentId" TEXT
REFERENCES "Appointment" ("id")
ON DELETE SET NULL
ON UPDATE CASCADE;

CREATE UNIQUE INDEX "Encounter_appointmentId_key"
ON "Encounter" ("appointmentId");

COMMIT;

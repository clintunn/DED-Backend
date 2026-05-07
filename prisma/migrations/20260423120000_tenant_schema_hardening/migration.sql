-- DropForeignKey
ALTER TABLE "ActionType" DROP CONSTRAINT IF EXISTS "ActionType_organizationId_fkey";

-- DropForeignKey
ALTER TABLE "EventType" DROP CONSTRAINT IF EXISTS "EventType_organizationId_fkey";

-- AlterTable
ALTER TABLE "ActionType" DROP COLUMN IF EXISTS "organizationId";

-- AlterTable
ALTER TABLE "EventType" DROP COLUMN IF EXISTS "organizationId";

-- AlterTable
ALTER TABLE "EventLog" ADD COLUMN "organizationId" TEXT;

-- Backfill existing event logs from parent events
UPDATE "EventLog" AS el
SET "organizationId" = e."organizationId"
FROM "Event" AS e
WHERE el."eventId" = e."id";

-- AlterTable
ALTER TABLE "EventLog" ALTER COLUMN "organizationId" SET NOT NULL;

-- CreateIndex
CREATE INDEX "EventLog_organizationId_createdAt_idx" ON "EventLog"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "EventLog_eventId_idx" ON "EventLog"("eventId");

-- AddForeignKey
ALTER TABLE "EventLog" ADD CONSTRAINT "EventLog_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

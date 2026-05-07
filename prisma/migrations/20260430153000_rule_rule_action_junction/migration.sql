-- CreateTable
CREATE TABLE "RuleAction" (
    "id" TEXT NOT NULL,
    "ruleId" TEXT NOT NULL,
    "actionTypeId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "RuleAction_pkey" PRIMARY KEY ("id")
);

-- Backfill junction from legacy Rule.actionTypeId (before dropping FK)
INSERT INTO "RuleAction" ("id", "ruleId", "actionTypeId", "sortOrder")
SELECT gen_random_uuid()::TEXT, r."id", r."actionTypeId", 0
FROM "Rule" r;

-- Merge actions from duplicate active rules onto canonical rule (lowest id) per org + event type
INSERT INTO "RuleAction" ("id", "ruleId", "actionTypeId", "sortOrder")
SELECT
    gen_random_uuid()::TEXT,
    k."keeper_id",
    sibling_ac."actionTypeId",
    base_mx.mx + ROW_NUMBER() OVER (PARTITION BY k."keeper_id" ORDER BY sibling_ac."id")
FROM (
    SELECT DISTINCT ON ("organizationId", "eventTypeId")
        "id" AS "keeper_id",
        "organizationId",
        "eventTypeId"
    FROM "Rule"
    WHERE "isActive" = true
    ORDER BY "organizationId", "eventTypeId", "id"
) AS k
INNER JOIN "Rule" rdup
    ON rdup."organizationId" = k."organizationId"
    AND rdup."eventTypeId" = k."eventTypeId"
    AND rdup."isActive" = true
    AND rdup."id" <> k."keeper_id"
INNER JOIN "RuleAction" sibling_ac ON sibling_ac."ruleId" = rdup."id"
CROSS JOIN LATERAL (
    SELECT COALESCE(MAX("sortOrder"), -1)::INTEGER AS mx
    FROM "RuleAction"
    WHERE "ruleId" = k."keeper_id"
) AS base_mx
WHERE NOT EXISTS (
    SELECT 1
    FROM "RuleAction" ex
    WHERE ex."ruleId" = k."keeper_id"
    AND ex."actionTypeId" = sibling_ac."actionTypeId"
);

-- Deactivate non-canonical duplicates (same org + event type)
UPDATE "Rule" r
SET "isActive" = false
FROM (
    SELECT DISTINCT ON ("organizationId", "eventTypeId")
        "id" AS "keeper_id",
        "organizationId",
        "eventTypeId"
    FROM "Rule"
    WHERE "isActive" = true
    ORDER BY "organizationId", "eventTypeId", "id"
) AS k
WHERE r."organizationId" = k."organizationId"
AND r."eventTypeId" = k."eventTypeId"
AND r."id" <> k."keeper_id"
AND r."isActive" = true;

-- CreateIndex (unique compound on junction)
CREATE UNIQUE INDEX "RuleAction_ruleId_actionTypeId_key" ON "RuleAction"("ruleId", "actionTypeId");

CREATE INDEX "RuleAction_ruleId_idx" ON "RuleAction"("ruleId");

-- AddForeignKey
ALTER TABLE "RuleAction" ADD CONSTRAINT "RuleAction_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "Rule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "RuleAction" ADD CONSTRAINT "RuleAction_actionTypeId_fkey" FOREIGN KEY ("actionTypeId") REFERENCES "ActionType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- DropForeignKey
ALTER TABLE "Rule" DROP CONSTRAINT "Rule_actionTypeId_fkey";

-- AlterTable
ALTER TABLE "Rule" DROP COLUMN "actionTypeId";

-- One active rule per org + event type
CREATE UNIQUE INDEX "Rule_organizationId_eventTypeId_active_unique" ON "Rule"("organizationId", "eventTypeId") WHERE "isActive" = true;

/*
  Warnings:

  - Added the required column `createdById` to the `Rule` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE "Rule" DROP CONSTRAINT "Rule_organizationId_fkey";

-- AlterTable
ALTER TABLE "EventType" ADD COLUMN     "recommendedActionTypeId" TEXT;

-- AlterTable
ALTER TABLE "Rule" ADD COLUMN     "createdById" TEXT NOT NULL;

-- CreateIndex
CREATE INDEX "EventType_recommendedActionTypeId_idx" ON "EventType"("recommendedActionTypeId");

-- AddForeignKey
ALTER TABLE "EventType" ADD CONSTRAINT "EventType_recommendedActionTypeId_fkey" FOREIGN KEY ("recommendedActionTypeId") REFERENCES "ActionType"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rule" ADD CONSTRAINT "Rule_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rule" ADD CONSTRAINT "Rule_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

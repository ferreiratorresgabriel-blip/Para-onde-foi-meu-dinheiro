-- AlterTable
ALTER TABLE "Bill" ADD COLUMN "dueDay" INTEGER;
ALTER TABLE "Bill" ADD COLUMN "lastRemindedAt" DATETIME;
ALTER TABLE "Bill" ADD COLUMN "matchKey" TEXT;

-- AlterTable
ALTER TABLE "Setting" ADD COLUMN "lastCoverageAlertOn" TEXT;

-- CreateTable
CREATE TABLE "PushSubscription" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" DATETIME
);

-- CreateTable
CREATE TABLE "DismissedBillSuggestion" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");

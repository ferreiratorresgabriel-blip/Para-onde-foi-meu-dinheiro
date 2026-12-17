-- CreateTable
CREATE TABLE "BankConnection" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "itemId" TEXT NOT NULL,
    "institution" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "executionStatus" TEXT,
    "consentExpiresAt" DATETIME,
    "requestedAt" DATETIME,
    "awaitingUpdate" BOOLEAN NOT NULL DEFAULT false,
    "syncedAt" DATETIME,
    "lastNewCount" INTEGER NOT NULL DEFAULT 0,
    "problem" TEXT,
    "accountsLinked" BOOLEAN NOT NULL DEFAULT false,
    "ignoredAccounts" TEXT NOT NULL DEFAULT '[]',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Account" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "bank" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "initialBalanceCents" INTEGER NOT NULL DEFAULT 0,
    "initialBalanceDate" TEXT NOT NULL,
    "reportedBalanceCents" INTEGER,
    "reportedBalanceDate" TEXT,
    "externalId" TEXT,
    "connectionId" INTEGER,
    "importKey" TEXT,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Account_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "BankConnection" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Account" ("archived", "bank", "createdAt", "externalId", "id", "importKey", "initialBalanceCents", "initialBalanceDate", "name", "reportedBalanceCents", "reportedBalanceDate", "type", "updatedAt") SELECT "archived", "bank", "createdAt", "externalId", "id", "importKey", "initialBalanceCents", "initialBalanceDate", "name", "reportedBalanceCents", "reportedBalanceDate", "type", "updatedAt" FROM "Account";
DROP TABLE "Account";
ALTER TABLE "new_Account" RENAME TO "Account";
CREATE UNIQUE INDEX "Account_externalId_key" ON "Account"("externalId");
CREATE UNIQUE INDEX "Account_importKey_key" ON "Account"("importKey");
CREATE INDEX "Account_connectionId_idx" ON "Account"("connectionId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "BankConnection_itemId_key" ON "BankConnection"("itemId");

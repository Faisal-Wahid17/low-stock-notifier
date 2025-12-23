-- CreateTable
CREATE TABLE "Setting" (
    "shop" TEXT NOT NULL PRIMARY KEY,
    "threshold" INTEGER NOT NULL DEFAULT 5,
    "accentColor" TEXT NOT NULL DEFAULT '#008060',
    "slackWebhookUrl" TEXT,
    "discordWebhookUrl" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

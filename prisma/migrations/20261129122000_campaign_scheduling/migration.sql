-- Campaign scheduling and recurring discovery.
ALTER TABLE "Campaign" ADD COLUMN "recurringInterval" TEXT NOT NULL DEFAULT 'NONE';
ALTER TABLE "Campaign" ADD COLUMN "nextRunAt" TIMESTAMP(3);

CREATE INDEX "Campaign_nextRunAt_idx" ON "Campaign"("nextRunAt");

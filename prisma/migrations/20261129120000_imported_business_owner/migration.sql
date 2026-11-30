-- Imported prospects must be private to the importing user. Legacy rows are
-- assigned to the first user who saved them as a lead; unowned legacy rows stay
-- hidden from everyone rather than leaking to an arbitrary account.
ALTER TABLE "Business" ADD COLUMN "ownerId" TEXT;

UPDATE "Business" AS b
SET "ownerId" = (
  SELECT l."userId" FROM "Lead" l
  WHERE l."businessId" = b."id"
  ORDER BY l."createdAt" ASC
  LIMIT 1
)
WHERE b."providerId" = 'import';

-- Namespace import keys by owner so two users can import the same prospect
-- without colliding on the (providerId, providerBusinessId) unique index.
UPDATE "Business"
SET "providerBusinessId" = COALESCE("ownerId", 'orphan') || ':' || "providerBusinessId"
WHERE "providerId" = 'import';

ALTER TABLE "Business"
ADD CONSTRAINT "Business_ownerId_fkey"
FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX "Business_ownerId_idx" ON "Business"("ownerId");
CREATE INDEX "Business_providerId_ownerId_idx" ON "Business"("providerId", "ownerId");

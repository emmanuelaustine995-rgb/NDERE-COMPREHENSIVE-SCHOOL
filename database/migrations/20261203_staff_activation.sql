-- Safe additive migration for staff login usernames and one-time activation links.
-- Existing user records are preserved; the new username column is nullable.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "username" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "User_username_key" ON "User"("username");

CREATE TABLE IF NOT EXISTS "StaffActivationToken" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "usedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StaffActivationToken_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "StaffActivationToken_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "StaffActivationToken_tokenHash_key"
  ON "StaffActivationToken"("tokenHash");
CREATE INDEX IF NOT EXISTS "StaffActivationToken_userId_expiresAt_idx"
  ON "StaffActivationToken"("userId", "expiresAt");

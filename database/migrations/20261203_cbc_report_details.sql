ALTER TABLE "LearnerReport"
  ADD COLUMN IF NOT EXISTS "learnerStrengths" TEXT,
  ADD COLUMN IF NOT EXISTS "areasForSupport" TEXT,
  ADD COLUMN IF NOT EXISTS "coreCompetencies" TEXT,
  ADD COLUMN IF NOT EXISTS "coreValues" TEXT,
  ADD COLUMN IF NOT EXISTS "communityServiceLearning" TEXT,
  ADD COLUMN IF NOT EXISTS "pertinentContemporaryIssues" TEXT,
  ADD COLUMN IF NOT EXISTS "learnerConduct" TEXT;

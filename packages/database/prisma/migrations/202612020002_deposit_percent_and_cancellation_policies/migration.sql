ALTER TABLE "tours"
  ADD COLUMN IF NOT EXISTS "cancellation_tiers" JSONB;

ALTER TABLE "tour_schedules"
  ADD COLUMN IF NOT EXISTS "deposit_percent" SMALLINT NOT NULL DEFAULT 50,
  ADD COLUMN IF NOT EXISTS "cancellation_policy_type" VARCHAR(20) NOT NULL DEFAULT 'weekday',
  ADD COLUMN IF NOT EXISTS "cancellation_tiers" JSONB;

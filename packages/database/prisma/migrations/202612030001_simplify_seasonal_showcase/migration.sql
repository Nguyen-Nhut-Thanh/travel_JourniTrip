-- Also supports a fresh database: the original showcase table was added with db push.
CREATE TABLE IF NOT EXISTS "seasonal_showcases" (
    "showcase_id" SERIAL PRIMARY KEY,
    "title" VARCHAR(255) NOT NULL,
    "caption" TEXT NOT NULL,
    "image_urls" JSONB NOT NULL
);

-- Preserve the full existing heading, caption and ordered image list.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema = 'public' AND table_name = 'seasonal_showcases' AND column_name = 'eyebrow') THEN
        UPDATE "seasonal_showcases" SET "title" = COALESCE(NULLIF(TRIM("eyebrow"), ''), "title");
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema = 'public' AND table_name = 'seasonal_showcases' AND column_name = 'description') THEN
        ALTER TABLE "seasonal_showcases" RENAME COLUMN "description" TO "caption";
    END IF;
END $$;

ALTER TABLE "seasonal_showcases"
    DROP COLUMN IF EXISTS "slug",
    DROP COLUMN IF EXISTS "eyebrow",
    DROP COLUMN IF EXISTS "subtitle",
    DROP COLUMN IF EXISTS "link_to",
    DROP COLUMN IF EXISTS "status",
    DROP COLUMN IF EXISTS "display_order",
    DROP COLUMN IF EXISTS "created_at",
    DROP COLUMN IF EXISTS "updated_at";

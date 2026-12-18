ALTER TABLE "drivers"
ADD COLUMN IF NOT EXISTS "last_location_at" timestamp;

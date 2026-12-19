ALTER TABLE "drivers"
ADD COLUMN IF NOT EXISTS "last_availability_at" timestamp;

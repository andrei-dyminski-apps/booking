-- No default and no backfill: the deployed database holds demo data only and is reset
-- before this release (README, "Deployment"), so the table is empty when it runs.
ALTER TABLE "listings" ADD COLUMN "address" JSONB NOT NULL;

ALTER TABLE "bookings" ADD COLUMN "completed_address" JSONB;

ALTER TYPE "NotificationType" ADD VALUE 'BOOKING_ADDRESS_CORRECTED';
ALTER TYPE "NotificationType" ADD VALUE 'LISTING_ADDRESS_CORRECTED';

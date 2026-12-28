-- CreateEnum
CREATE TYPE "PhotoStatus" AS ENUM ('PENDING', 'PROCESSING', 'READY', 'FAILED');

-- CreateEnum
CREATE TYPE "PhotoFailure" AS ENUM ('NOT_A_PICTURE', 'TOO_MANY_PIXELS', 'UPLOAD_MISSING', 'PROCESSING_FAILED');

-- CreateTable
CREATE TABLE "listing_photos" (
    "id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "status" "PhotoStatus" NOT NULL DEFAULT 'PENDING',
    "failure" "PhotoFailure",
    "object_prefix" TEXT NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "placeholder" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "listing_photos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "photo_deletions" (
    "key" TEXT NOT NULL,
    "available_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "photo_deletions_pkey" PRIMARY KEY ("key")
);

-- Prisma would write a unique index here. A constraint of the same name can be deferred to
-- the end of the statement, so one UPDATE may rewrite a whole order without two photos
-- meeting on a position halfway through it.
ALTER TABLE "listing_photos" ADD CONSTRAINT "listing_photos_position_key"
    UNIQUE ("listing_id", "position") DEFERRABLE INITIALLY IMMEDIATE;

-- What a visitor is shown is whole, and a failure says why: the rules `listingPhotoSchema`
-- reads every row by.
ALTER TABLE "listing_photos" ADD CONSTRAINT "listing_photos_ready_is_complete"
    CHECK ("status" <> 'READY' OR ("width" > 0 AND "height" > 0 AND "placeholder" IS NOT NULL));
ALTER TABLE "listing_photos" ADD CONSTRAINT "listing_photos_failure_named"
    CHECK (("status" = 'FAILED') = ("failure" IS NOT NULL));

-- What the sweep looks for: uploads nobody finished and photos whose job was lost.
CREATE INDEX "listing_photos_unfinished_idx" ON "listing_photos"("updated_at")
    WHERE "status" IN ('PENDING', 'PROCESSING');

-- CreateIndex
CREATE INDEX "photo_deletions_available_at_idx" ON "photo_deletions"("available_at");

-- AddForeignKey
ALTER TABLE "listing_photos" ADD CONSTRAINT "listing_photos_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The public point of a listing, drawn by the API within APPROXIMATE_LOCATION_RADIUS_M of the
-- exact point of its address. No default and no backfill: an address saved before this
-- release may have no coordinates to draw from, and the deployed database holds demo data
-- only and is reset before this release (README, "Resetting the deployed database before a
-- release"), so the table is empty when it runs.
ALTER TABLE "listings"
ADD COLUMN "map_latitude" DOUBLE PRECISION NOT NULL,
ADD COLUMN "map_longitude" DOUBLE PRECISION NOT NULL;

-- The contract's bounds on the column, for the writes that go around the API.
ALTER TABLE "listings" ADD CONSTRAINT "listings_map_point_within_globe"
  CHECK ("map_latitude" BETWEEN -90 AND 90 AND "map_longitude" BETWEEN -180 AND 180);

-- What the catalogue's map narrows by.
CREATE INDEX "listings_map_point_idx" ON "listings"("map_latitude", "map_longitude");

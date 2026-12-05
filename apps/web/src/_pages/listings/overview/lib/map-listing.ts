import type { Listing } from "@repo/contracts";

/**
 * What the map draws of a listing: its marker and the small card it opens. The page hands
 * the map this rather than the whole `Listing`, which the server's list already carries —
 * the description alone would otherwise travel to the browser twice on every new area.
 */
export type MapListing = Pick<
  Listing,
  | "id"
  | "title"
  | "city"
  | "country"
  | "capacity"
  | "pricePerNightCents"
  | "location"
>;

export function toMapListing({
  id,
  title,
  city,
  country,
  capacity,
  pricePerNightCents,
  location,
}: Listing): MapListing {
  return { id, title, city, country, capacity, pricePerNightCents, location };
}

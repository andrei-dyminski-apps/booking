import type { Listing } from "@repo/contracts";
import { countryName } from "#shared/lib";

/** Where a listing is, as one muted line: the city and the country's name. */
export const ListingPlace = ({
  listing: { city, country },
}: {
  listing: Pick<Listing, "city" | "country">;
}) => (
  <p className="text-sm text-muted-foreground">
    {city}, {countryName(country)}
  </p>
);

import { earliestToday, Role } from "@repo/contracts";
import { ListingForm } from "#features/save-listing";
import { requireRole } from "#shared/api";
import { googleMaps, ROUTES } from "#shared/config";
import { countryOptions } from "#shared/lib";
import { NewListingCard } from "./new-listing-card";

export const NewListingPage = async () => {
  await requireRole(Role.USER, ROUTES.newListing);

  return (
    <NewListingCard>
      <ListingForm
        earliest={earliestToday()}
        countries={countryOptions()}
        maps={googleMaps()}
      />
    </NewListingCard>
  );
};

import { earliestToday, Role } from "@repo/contracts";
import { DeleteListingButton } from "#features/delete-listing";
import { ListingForm } from "#features/save-listing";
import { requireRole } from "#shared/api";
import { googleMaps, ROUTES } from "#shared/config";
import { countryOptions, requireId } from "#shared/lib";
import { ownListing } from "../api/own-listing";
import { EditListingCard } from "./edit-listing-card";

export const EditListingPage = async ({
  params,
}: PageProps<"/dashboard/listings/[id]">) => {
  const id = requireId((await params).id);
  await requireRole(Role.USER, ROUTES.editListing(id));
  const listing = await ownListing(id);

  return (
    <EditListingCard>
      <ListingForm
        listing={listing}
        earliest={earliestToday()}
        countries={countryOptions()}
        maps={googleMaps()}
        extraAction={<DeleteListingButton listingId={listing.id} />}
      />
    </EditListingCard>
  );
};

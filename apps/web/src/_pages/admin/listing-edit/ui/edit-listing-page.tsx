import { earliestToday, Role } from "@repo/contracts";
import { DeleteListingButton } from "#features/delete-listing";
import { PhotosCard } from "#features/listing-photos";
import {
  ListingForm,
  ListingFormCard,
  RetiredAddressForm,
} from "#features/save-listing";
import { requireRole } from "#shared/api";
import { googleMaps, ROUTES, storageUploadOrigin } from "#shared/config";
import { countryOptions, requireId } from "#shared/lib";
import { anyListing } from "../api/any-listing";
import { EditListingCard } from "./edit-listing-card";

/**
 * The owner's edit screen, opened by the role that may edit any row. The form and the
 * delete are the same features the owner runs — the rules they meet are the API's, and
 * the only thing this screen decides differently is which rows it shows and where
 * "Cancel" leads.
 */
export const EditListingPage = async ({
  params,
}: PageProps<"/admin/listings/[id]">) => {
  const id = requireId((await params).id);

  await requireRole(Role.ADMIN, ROUTES.adminListing(id));

  const listing = await anyListing(id);

  if (listing.retired) {
    return (
      <ListingFormCard
        title="Correct check-in address"
        description={`${listing.title} is retired. The host and guests with confirmed upcoming stays will be notified of changes.`}
      >
        <RetiredAddressForm
          listing={listing}
          cancelHref={ROUTES.admin}
          maps={googleMaps()}
        />
      </ListingFormCard>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {listing.photoUploads && storageUploadOrigin() !== null && (
        <PhotosCard
          listing={{
            id: listing.id,
            title: listing.title,
            photos: listing.photos,
          }}
        />
      )}
      <EditListingCard>
        <ListingForm
          listing={listing}
          canCorrectBookedAddress
          earliest={earliestToday()}
          countries={countryOptions()}
          maps={googleMaps()}
          cancelHref={ROUTES.admin}
          extraAction={<DeleteListingButton listingId={listing.id} />}
        />
      </EditListingCard>
    </div>
  );
};

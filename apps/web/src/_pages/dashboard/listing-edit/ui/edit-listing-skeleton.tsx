import { PhotosCardSkeleton } from "#features/listing-photos";
import { ListingFormSkeleton } from "#features/save-listing";
import { googleMapsApiKey, storageUploadOrigin } from "#shared/config";
import { EditListingCard } from "./edit-listing-card";

/**
 * The wait `app/dashboard/listings/[id]/loading.tsx` draws: the screen's own frame around
 * the form's wait. Without it the nearest `loading.tsx` is the section's own, a grid of
 * listing cards that would then give way to a single form.
 *
 * Where photos can be uploaded their card stands above the form, and how many rows it has
 * is not known until the listing arrives, so the wait ends with it: a form drawn under it
 * would be pushed down.
 */
export const EditListingSkeleton = () =>
  storageUploadOrigin() === null ? (
    <EditListingCard>
      <ListingFormSkeleton editing mapped={googleMapsApiKey() !== null} />
    </EditListingCard>
  ) : (
    <PhotosCardSkeleton />
  );

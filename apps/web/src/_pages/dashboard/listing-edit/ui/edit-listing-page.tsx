import { redirect } from "next/navigation";
import { earliestToday, Role } from "@repo/contracts";
import { DeleteListingButton } from "#features/delete-listing";
import { PhotosCard } from "#features/listing-photos";
import { ListingForm } from "#features/save-listing";
import { requireRole } from "#shared/api";
import {
  googleMaps,
  PUBLISHED_PARAM,
  ROUTES,
  storageUploadOrigin,
} from "#shared/config";
import { countryOptions, requireId, singleParam } from "#shared/lib";
import { ownListing } from "../api/own-listing";
import { EditListingCard } from "./edit-listing-card";

export const EditListingPage = async ({
  params,
  searchParams,
}: PageProps<"/dashboard/listings/[id]">) => {
  const id = requireId((await params).id);
  await requireRole(Role.USER, ROUTES.editListing(id));
  const listing = await ownListing(id);
  const published =
    singleParam((await searchParams)[PUBLISHED_PARAM.key]) ===
    PUBLISHED_PARAM.value;
  const takesPhotos = listing.photoUploads && storageUploadOrigin() !== null;

  // Publishing leads here for the photos, and only the API knows whether it has a bucket for
  // them. Without one its host goes where publishing leads on a site without photos.
  if (published && !takesPhotos) redirect(ROUTES.dashboard);

  return (
    <div className="flex flex-col gap-6">
      {takesPhotos && (
        <PhotosCard
          published={published}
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
          earliest={earliestToday()}
          countries={countryOptions()}
          maps={googleMaps()}
          extraAction={<DeleteListingButton listingId={listing.id} />}
        />
      </EditListingCard>
    </div>
  );
};

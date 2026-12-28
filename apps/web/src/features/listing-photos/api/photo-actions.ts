"use server";

import { revalidateTag, unstable_cache, updateTag } from "next/cache";
import { photoOrderSchema, type ListingPhoto } from "@repo/contracts";
import { listingsApi, photosApi, refusedWith } from "#shared/api";
import { CATALOGUE_TAG, listingTag } from "#shared/config";
import { NO_FORM_ERRORS, toFormErrors, type FormErrors } from "#shared/lib";

/** What a new order came to: the photos in it, or why it was not taken. */
export type OrderResult =
  | { photos: ListingPhoto[] }
  /** The listing's photos are not the ones that were ordered: another tab's doing. */
  | { outdated: true }
  | { message: string };

/** A listing's photos are part of its row and of its card in the catalogue. */
function photosChanged(listingId: string): void {
  updateTag(listingTag(listingId));
  revalidateTag(CATALOGUE_TAG, "max");
}

export async function orderPhotosAction(
  listingId: string,
  photoIds: string[],
): Promise<OrderResult> {
  const parsed = photoOrderSchema.safeParse({ photoIds });

  if (!parsed.success) return { outdated: true };

  try {
    const photos = await photosApi.reorder(listingId, parsed.data);

    photosChanged(listingId);

    return { photos };
  } catch (error) {
    if (refusedWith(error, "PHOTO_ORDER_OUTDATED")) return { outdated: true };

    return {
      message:
        toFormErrors(error).message ??
        "The order could not be saved. Try again.",
    };
  }
}

/** One already gone — removed in another tab — is what was asked for. */
export async function removePhotoAction(
  listingId: string,
  photoId: string,
): Promise<FormErrors> {
  try {
    await photosApi.remove(photoId);
  } catch (error) {
    if (!refusedWith(error, "PHOTO_NOT_FOUND")) return toFormErrors(error);
  }

  photosChanged(listingId);

  return NO_FORM_ERRORS;
}

/**
 * Called when the stream says a photo of the listing is ready, for visitors to see it now
 * rather than when the cached row expires.
 *
 * An action is an endpoint anybody signed in can call, and one that only invalidated would
 * empty the catalogue's cache as often as it was asked to. So it looks first: the caller has
 * to be somebody the API lets edit the listing, and its photos have to be ones no call has
 * announced yet — after which they are.
 */
export async function publishPhotosAction(listingId: string): Promise<void> {
  try {
    const { photos } = await listingsApi.editable(listingId);
    const ready = photos.filter(({ status }) => status === "READY");

    if (ready.length > 0 && (await isNews(listingId, ready))) {
      photosChanged(listingId);
    }
  } catch (error) {
    // Nothing is lost but time: the cached row expires on its own.
    toFormErrors(error);
  }
}

/**
 * `true` the first time it is asked about these photos in this order. The cache remembers
 * which it was asked about, and runs the function only for an entry it does not have. The
 * listing's own cached row cannot tell: of a listing nobody has opened yet there is none, so
 * reading it answers with the new photos, while the catalogue still shows the card without.
 */
async function isNews(
  listingId: string,
  photos: readonly ListingPhoto[],
): Promise<boolean> {
  let news = false;

  await unstable_cache(
    () => {
      news = true;

      return Promise.resolve(true);
    },
    ["announced-photos", listingId, ...photos.map(({ id }) => id)],
    { revalidate: false },
  )();

  return news;
}

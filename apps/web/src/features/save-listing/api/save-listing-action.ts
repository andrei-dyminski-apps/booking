"use server";

import { refresh, revalidateTag, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import {
  createListingSchema,
  updateListingSchema,
  type CreateListingInput,
  type ListingAddress,
} from "@repo/contracts";
import { listingsApi, redirectToListingsSection } from "#shared/api";
import {
  CATALOGUE_TAG,
  listingTag,
  ROUTES,
  storageUploadOrigin,
} from "#shared/config";
import { toFieldErrors, toFormErrors, type FormErrors } from "#shared/lib";

/**
 * One action for both screens, because the form is one form: creating a listing and
 * editing one submit the same fields — the four of the row and the exceptions to its price
 * — and which of the two happens is decided by whether the form hands it a listing.
 *
 * `createListingSchema` validates both, and it has already validated the same values in
 * the browser — this is the endpoint's own parse, because an action is reachable by
 * anything that can spell its id and the shape of `values` is a claim until it is read.
 * The API accepts a subset for a PATCH, but this form never sends one — every field is on
 * screen with its current value, so the stricter of the two schemas is also the honest
 * one, and `updateListingSchema` would only accept an emptier body than the form can
 * produce.
 */
export async function saveListingAction(
  /**
   * The listing being edited and the `updatedAt` it was read at, or `null` for a new one.
   * The stamp goes to the API as `expectedUpdatedAt`, so a save made against a copy that
   * somebody else has saved over since is refused rather than written over theirs.
   * `keepsAddress` leaves the address out of the `PATCH`, so the API keeps the stored one —
   * and refuses a move to another city or country that has not said what becomes of it.
   */
  edited: { id: string; updatedAt: string; keepsAddress: boolean } | null,
  _state: FormErrors,
  values: CreateListingInput,
): Promise<FormErrors> {
  const listingId = edited?.id ?? null;
  const parsed = createListingSchema.safeParse(values);
  let publishedId: string | null = null;

  if (!parsed.success) {
    return { message: null, fields: toFieldErrors(parsed.error.issues) };
  }

  try {
    if (edited === null) {
      publishedId = (await listingsApi.create(parsed.data)).id;
    } else {
      const { address, ...fields } = parsed.data;

      await listingsApi.update(edited.id, {
        ...fields,
        ...(edited.keepsAddress ? {} : { address }),
        expectedUpdatedAt: edited.updatedAt,
      });
    }
  } catch (error) {
    return toFormErrors(error);
  }

  // The author's own tag first, everybody else's second, which is the order every write
  // here uses. The row this author has just edited is the one they are about to be sent
  // to a screen that reads, and being shown their own change a beat late reads as a lost
  // save — so that read waits for a fresh answer. Every page of the catalogue now
  // describes something that is no longer true as well, and the rest of the site can be
  // shown the previous answer while a new one is fetched behind it: that is `"max"`.
  //
  // The exceptions to the price travel in the same read of the listing, so this one tag
  // covers them too: the save that changes them is the save that changes the row.
  //
  // A listing that has just been created has no tag to update — nothing has read it yet,
  // and the id it would be spelled with is the one this answer only just handed back.
  if (listingId !== null) updateTag(listingTag(listingId));

  revalidateTag(CATALOGUE_TAG, "max");

  // The dashboard and the admin's list read the listings with `no-store`, so nothing is
  // cached on the server; what this clears is the client's router cache, which would
  // otherwise show the visitor the list as it was before they changed it.
  refresh();

  // A photo needs a listing to belong to, so publishing one leads to where they are added.
  if (publishedId !== null && storageUploadOrigin() !== null) {
    redirect(ROUTES.publishedListing(publishedId));
  }

  // Back to the section the author works from — an owner's dashboard, or the admin's list
  // of every listing.
  return redirectToListingsSection();
}

export async function correctListingAddressAction(
  id: string,
  expectedUpdatedAt: string,
  _state: FormErrors,
  values: { address: ListingAddress },
): Promise<FormErrors> {
  const parsed = updateListingSchema.safeParse({
    address: values.address,
    expectedUpdatedAt,
  });
  if (!parsed.success) {
    return { message: null, fields: toFieldErrors(parsed.error.issues) };
  }

  try {
    await listingsApi.update(id, parsed.data);
  } catch (error) {
    return toFormErrors(error);
  }

  updateTag(listingTag(id));
  refresh();

  return redirectToListingsSection();
}

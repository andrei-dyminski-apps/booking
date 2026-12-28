import { z } from "zod";
import {
  listingPhotoListSchema,
  photoUploadSchema,
  type CreatePhotoInput,
  type ListingPhoto,
  type PhotoOrderInput,
  type PhotoUpload,
} from "@repo/contracts";
import { apiRequest } from "./http-client";

/**
 * The host's half of the photos resource. The file itself is not here: `create` answers
 * with an address of the bucket's, and `features/listing-photos` sends the file there. What
 * a visitor is shown is `photo-file.ts`.
 */
export const photosApi = {
  create: (listingId: string, input: CreatePhotoInput): Promise<PhotoUpload> =>
    apiRequest({
      method: "POST",
      path: `/listings/${encodeURIComponent(listingId)}/photos`,
      schema: photoUploadSchema,
      body: input,
    }),

  /** The file is in the bucket; the photo is prepared after the answer. */
  uploaded: (id: string): Promise<void> =>
    apiRequest({
      method: "POST",
      path: `/photos/${encodeURIComponent(id)}/uploaded`,
      schema: z.void(),
    }),

  reorder: (
    listingId: string,
    input: PhotoOrderInput,
  ): Promise<ListingPhoto[]> =>
    apiRequest({
      method: "PATCH",
      path: `/listings/${encodeURIComponent(listingId)}/photos/order`,
      schema: listingPhotoListSchema,
      body: input,
    }),

  remove: (id: string): Promise<void> =>
    apiRequest({
      method: "DELETE",
      path: `/photos/${encodeURIComponent(id)}`,
      schema: z.void(),
    }),
};

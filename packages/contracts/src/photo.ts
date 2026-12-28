import { z } from "zod";
import { PhotoFailure, PhotoStatus } from "./enums.js";
import { rule } from "./error-code.js";
import {
  MAX_LISTING_PHOTOS,
  MAX_PHOTO_BYTES,
  PHOTO_CONTENT_TYPES,
  PHOTO_FILES,
} from "./photo-files.js";

export const photoFileSchema = z.enum(PHOTO_FILES);

export const photoStatusSchema = z.enum(PhotoStatus);
export const photoFailureSchema = z.enum(PhotoFailure);

/**
 * A photo a visitor can be shown. `width` and `height` are the photo's own, turned the way
 * it is looked at, so a page can reserve its box — or, of a strip too tall to be served
 * whole, what it was shrunk to; `placeholder` is a picture of a few
 * pixels, a data URL to draw behind it until it loads.
 */
export const readyPhotoSchema = z.object({
  id: z.uuid(),
  status: z.literal(PhotoStatus.READY),
  width: z.int().positive(),
  height: z.int().positive(),
  placeholder: z.string().startsWith("data:image/webp;base64,"),
});

/**
 * A photo as its host sees it, in whichever state it is:
 *
 * - `PENDING` — the API gave out an address to upload to, and has not been told the file is
 *   there. One left so is removed after an hour.
 * - `PROCESSING` — uploaded, being turned into what visitors are served.
 * - `READY` — shown to visitors.
 * - `FAILED` — nothing could be made of the file; `failure` says why.
 */
export const listingPhotoSchema = z.discriminatedUnion("status", [
  readyPhotoSchema,
  z.object({ id: z.uuid(), status: z.literal(PhotoStatus.PENDING) }),
  z.object({ id: z.uuid(), status: z.literal(PhotoStatus.PROCESSING) }),
  z.object({
    id: z.uuid(),
    status: z.literal(PhotoStatus.FAILED),
    failure: photoFailureSchema,
  }),
]);

const MAX_PHOTO_MEGABYTES = MAX_PHOTO_BYTES / 1024 / 1024;

const SIZE = rule("PHOTO_SIZE_INVALID", "The file is empty");

/**
 * What a browser is about to upload. Both are signed into the address it is given, so the
 * bucket refuses a file of another type or length; neither says what the file really is.
 */
export const createPhotoSchema = z.object({
  contentType: z.enum(PHOTO_CONTENT_TYPES, {
    error: rule("PHOTO_TYPE_UNSUPPORTED", "Choose a JPEG, PNG or WebP photo"),
  }),
  sizeBytes: z
    .int({ error: SIZE })
    .min(1, { error: SIZE })
    .max(MAX_PHOTO_BYTES, {
      error: rule(
        "PHOTO_TOO_LARGE",
        `A photo may not be larger than ${String(MAX_PHOTO_MEGABYTES)} MB`,
        { maximumBytes: MAX_PHOTO_BYTES },
      ),
    }),
});

/**
 * Where to send the file: a `PUT` of exactly the bytes and the `Content-Type` that were
 * named, straight to the bucket, before `expiresAt`. Then `POST /photos/:id/uploaded`.
 */
export const photoUploadSchema = z.object({
  photo: listingPhotoSchema,
  uploadUrl: z.url(),
  expiresAt: z.iso.datetime(),
});

/** Every photo of the listing in its new order, the first one its cover. */
export const photoOrderSchema = z.object({
  photoIds: z
    .array(z.uuid())
    .min(1)
    .max(MAX_LISTING_PHOTOS)
    .refine((ids) => new Set(ids).size === ids.length, {
      error: rule("PHOTO_ORDER_DUPLICATED", "Name each photo once"),
    }),
});

export const listingPhotoListSchema = z.array(listingPhotoSchema);

export type ReadyPhoto = z.infer<typeof readyPhotoSchema>;
export type ListingPhoto = z.infer<typeof listingPhotoSchema>;
export type CreatePhotoInput = z.infer<typeof createPhotoSchema>;
export type PhotoUpload = z.infer<typeof photoUploadSchema>;
export type PhotoOrderInput = z.infer<typeof photoOrderSchema>;

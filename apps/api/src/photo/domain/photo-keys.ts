import { PHOTO_FILES, type PhotoFile } from "@repo/contracts";

/**
 * Where everything of a photo lives in the bucket. An upload is never served and a variant
 * is never a visitor's bytes, so the two halves are two prefixes: the bucket's own lifecycle
 * rule expires the first (`docs/deployment.md`).
 */
const UPLOADS = "uploads";
const PHOTOS = "photos";

/** What sets the demo's pictures apart: put there once by `photos:seed`, shared by every seed. */
const SEED_PREFIX = `${PHOTOS}/seed-`;

export function uploadKey(photoId: string): string {
  return `${UPLOADS}/${photoId}`;
}

/** The prefix a photo a host uploads is given; the seed gives its rows `seedObjectPrefix`. */
export function objectPrefixOf(photoId: string): string {
  return `${PHOTOS}/${photoId}`;
}

export function seedObjectPrefix(name: string): string {
  return `${SEED_PREFIX}${name}`;
}

/** What `photos:seed` has put in the bucket, for `db:seed` to write rows from. */
export const SEED_INDEX_KEY = `${SEED_PREFIX}index.json`;

export function variantKey(objectPrefix: string, file: PhotoFile): string {
  return `${objectPrefix}/${file}`;
}

/**
 * What the bucket may lose once a photo is gone: its variants, or nothing for a picture of
 * the demo, which the next seed's rows name again.
 */
export function removableKeys(objectPrefix: string): string[] {
  return objectPrefix.startsWith(SEED_PREFIX)
    ? []
    : PHOTO_FILES.map((file) => variantKey(objectPrefix, file));
}

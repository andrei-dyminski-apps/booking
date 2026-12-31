/**
 * What a page needs to draw a photo or to bound an upload, in a file that imports nothing:
 * every card of the catalogue reads it, and a guest's pages do not download zod for that.
 * The schemas are in `photo.ts`.
 */

/** How many photos a listing may hold, the ones still being prepared or refused included. */
export const MAX_LISTING_PHOTOS = 12;

/** The largest file a host may upload: above what a phone's camera usually writes, 10 MB. */
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

/**
 * The most pixels a photo may hold, 25 megapixels: what a phone's camera takes unless
 * asked for its finest. A bound of its own beside the bytes, because a small file can unpack into
 * gigabytes. Only the server can hold a file to it, once it has read it.
 */
export const MAX_PHOTO_PIXELS = 25_000_000;

/** What a host may upload. The type is what the browser claims; the worker reads the bytes. */
export const PHOTO_CONTENT_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type PhotoContentType = (typeof PHOTO_CONTENT_TYPES)[number];

/**
 * What a visitor is served: every photo in these widths, each in both formats. 672 is a card
 * across a phone's window at up to 1.75 pixels to one, the phone PageSpeed measures with, and
 * about half the bytes of 960; the widest is for a photo filling a retina laptop's screen. A
 * photo narrower than a width is served as wide as it is under that width's name.
 */
export const PHOTO_WIDTHS = [480, 672, 960, 1600, 2880] as const;
export const PHOTO_FORMATS = ["avif", "webp"] as const;

export type PhotoWidth = (typeof PHOTO_WIDTHS)[number];
export type PhotoFormat = (typeof PHOTO_FORMATS)[number];

/** `960.avif` — the last segment of a variant's address, on the API and on the site. */
export type PhotoFile = `${PhotoWidth}.${PhotoFormat}`;

export const PHOTO_FILES = PHOTO_WIDTHS.flatMap((width) =>
  PHOTO_FORMATS.map((format): PhotoFile => `${width}.${format}`),
);

/**
 * Where a variant is read, below the API's address and the site's alike. What an address
 * shows never changes — another photo is another id — so an answer may be kept for good.
 */
export function photoPath(photoId: string, file: PhotoFile): string {
  return `/photos/${photoId}/${file}`;
}

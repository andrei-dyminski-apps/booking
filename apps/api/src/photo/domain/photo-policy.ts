import { addMinutes, addSeconds, max } from "date-fns";

/** How long an address to upload to is good for. */
export const UPLOAD_LIFETIME_SECONDS = 5 * 60;

/** After this a photo nobody finished uploading is removed. */
export const ABANDONED_AFTER_MINUTES = 60;

/** A photo still being prepared after this has lost its job, and is queued again. */
export const STALLED_AFTER_MINUTES = 2;

/**
 * How many runs may end without a word — the process gone with them — before the photo is
 * given up: a file that takes the API down would otherwise take it down once a minute.
 */
export const MAX_PHOTO_ATTEMPTS = 3;

/** The longest pause between two tries at deleting an object. */
const MAX_DELETION_PAUSE_MINUTES = 6 * 60;

/**
 * When the upload of a photo may be deleted for good: not before the address it was given
 * has expired, since a file sent to it later would come back with no row to name it. The
 * margin is for two clocks that disagree.
 */
export function uploadDeletableAt(photoCreatedAt: Date, now: Date): Date {
  return max([now, addSeconds(photoCreatedAt, UPLOAD_LIFETIME_SECONDS + 60)]);
}

/** When to try deleting an object again after `attempts` failures: 1, 2, 4 … minutes. */
export function deletionRetryAt(attempts: number, now: Date): Date {
  return addMinutes(
    now,
    Math.min(2 ** (attempts - 1), MAX_DELETION_PAUSE_MINUTES),
  );
}

import { z } from "zod";
import { notFound } from "next/navigation";
import { ApiResponseError } from "../api";
import { HTTP_STATUS } from "../config";

/** Every id the API addresses a row by is one of these, in every schema of the contract. */
const recordId = z.uuid();

/** Whether a path segment can name a row at all. */
export function isRecordId(id: string): boolean {
  return recordId.safeParse(id).success;
}

/**
 * The id a route was asked for, or a page that is not there.
 *
 * A path segment is untrusted text like any other, and the API refuses one that cannot be
 * an id with a `400` from `ParseUUIDPipe` — before it has looked for a row at all. That
 * status is a statement about the request rather than about the row, so it is not
 * something `orNotFound` may translate: the same status from a read whose window this
 * side computed would be a drift from the contract, and has to keep reaching the console.
 * What a page can settle for itself is that a segment which cannot name a row names
 * nothing, which is the 404 an id naming no row already gets.
 */
export function requireId(id: string): string {
  if (!isRecordId(id)) notFound();

  return id;
}

/**
 * A row the API says is not there is a page that is not there. Every screen built on a
 * single row makes the same translation, and each of them would otherwise have to
 * remember that only a 404 becomes one — an unreachable API and a 500 are failures of
 * this request rather than statements about the id in the URL, and have to propagate.
 */
export async function orNotFound<T>(read: Promise<T>): Promise<T> {
  try {
    return await read;
  } catch (error) {
    if (isMissing(error)) notFound();

    throw error;
  }
}

/**
 * The same translation for a page that draws the missing row itself: `null` for a 404, and
 * every other failure still propagates. `notFound()` with no `Suspense` boundary above the
 * page makes Next.js throw the rendered document away and send an empty body, which stays
 * blank until the scripts have loaded.
 */
export async function orNull<T>(read: Promise<T>): Promise<T | null> {
  try {
    return await read;
  } catch (error) {
    if (isMissing(error)) return null;

    throw error;
  }
}

function isMissing(error: unknown): boolean {
  return (
    error instanceof ApiResponseError && error.status === HTTP_STATUS.NOT_FOUND
  );
}

/**
 * The bounds a screen draws before it checks anything against a schema — the stars of a
 * rating, the room left in a message, the circle around a listing — in a file that imports
 * nothing, so a page does not download zod for a number. The schemas are built from them.
 */

/**
 * How far, in metres, a listing's public `location` may lie from the exact point of its
 * address. The listing page draws a circle of this radius around the public point, and the
 * true place is always inside it.
 */
export const APPROXIMATE_LOCATION_RADIUS_M = 400;

/**
 * Stars, whole ones. The bounds are written on the column as well
 * (`reviews_rating_within_contract`), for the writes that go around the API — the same
 * pairing `MAX_PRICE` has with its `CHECK`.
 */
export const MIN_RATING = 1;
export const MAX_RATING = 5;

/** The longest message one request may carry: a few paragraphs, never a document. */
export const MAX_MESSAGE_LENGTH = 2000;

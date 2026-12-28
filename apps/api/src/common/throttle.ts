import { minutes } from "@nestjs/throttler";

/** The ceiling per address on every route that does not state its own, `/docs` included. */
export const API_WIDE = { ttl: minutes(1), limit: 120 };

/**
 * The limit the public reads carry instead of the API-wide one — the three of the
 * catalogue in `ListingController` and a listing's reviews in `ReviewController` — and the
 * reason is that "per address" stops meaning "per visitor" for exactly these routes. It
 * lives here rather than beside either controller because both apply it.
 *
 * They are the only `@Public()` reads, which is why the frontend caches them — and a
 * cached read is served from that server rather than from a browser: it reaches this API
 * from the frontend's single address, with no `x-forwarded-for` to bucket it by. Attaching
 * one would not help either; the header would go into the Data Cache key and split the
 * shared entry per visitor, which is the opposite of what caching them is for. So every
 * visitor browsing the catalogue arrives here as one client, and the default 120 a minute
 * is a ceiling on the whole site's cache misses rather than on one client's requests.
 *
 * 600 is what a cold cache costs rather than a number picked for the feel of it: a page
 * of the catalogue and a listing beside its availability are three URLs, the frontend
 * stores each of them for a minute, and the filters are free text — so the misses scale
 * with the searches being asked, not with the visitors asking them. The catalogue's map
 * is the largest source of them, a page per area a visitor pans to, which is why the
 * frontend writes an area only on a grid of its zoom rather than to the metre. It is
 * still a limit: `limit` caps a page at 50 rows and the availability window at a year,
 * so nothing here hands over the table faster than it would without one.
 *
 * A route that stops being public stops needing this — the session buckets it by visitor
 * again, and the default is the right ceiling for that.
 */
export const CATALOGUE_READS = { default: { ttl: minutes(1), limit: 600 } };

/**
 * A listing's photos, asked for by the frontend's `/photos/…` on a visitor's behalf and
 * counted by that visitor: only what the CDN in front of it has not kept yet arrives here,
 * and a first look at the catalogue is a card's worth of those per listing.
 */
export const PHOTO_READS = { default: { ttl: minutes(1), limit: 600 } };

/**
 * Addresses to upload a photo to. Each lets its holder put up to 15 MB in the bucket, so it
 * is counted tighter than an ordinary write: two listings' worth of photos a minute, with
 * some left for trying one again.
 */
export const PHOTO_UPLOADS = { default: { ttl: minutes(1), limit: 30 } };

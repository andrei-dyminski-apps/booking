# Catalogue and lists

How the catalogue, its map and the list of stays are searched and paged. The project itself is introduced in the [README](../README.md).

## The catalogue

`GET /listings` is the one read of this API that is a search rather than a lookup, and
everything about it is in the query string, so a filtered catalogue is a link somebody can
send:

| Parameter                        | What it narrows                                              |
| -------------------------------- | ------------------------------------------------------------ |
| `city`                           | a part of the city's name, in any case                       |
| `country`                        | an ISO 3166-1 alpha-2 code, in any case                      |
| `from`, `to`                     | free for those nights — both or neither, check-out exclusive |
| `minPriceCents`, `maxPriceCents` | the nightly price, in whole cents like the column            |
| `guests`                         | listings that hold at least that many                        |
| `bounds`                         | a map area, `south,west,north,east` in degrees — see below   |
| `sort`                           | `newest` (the default), `oldest`, `priceAsc`, `priceDesc`    |
| `cursor`, `limit`                | the page: a cursor from the previous answer, at most 50 rows |

The answer is `{ items, nextCursor }`, and `nextCursor` is `null` on the last page.

- **`bounds` filters on the public point, not the address.** It is the box of the map on
  the catalogue's screen, and a listing is inside it when its approximate `location` is —
  the point that map draws, so the exact coordinates never decide what a box shows. A west
  edge east of the east edge is a box across the antimeridian, answered as both halves
  either side of it; a south edge above the north one is `MAP_BOUNDS_INVERTED`, anything
  that is not four numbers in range `MAP_BOUNDS_INVALID`. The two columns carry a b-tree
  index and no PostGIS: at this size a range on two floats is all a box needs.

- **The pages are keyset, not offset.** A listing published while somebody is paging shifts
  every offset after it — one row shown twice, another skipped. The cursor names the row a
  page ended on (the key its ordering sorts by, the `id` beside it and the `sort` itself,
  base64 and opaque) and the next page is everything that sorts after it. It does not have
  to still exist, which is why the comparison is written out instead of handed to Prisma's
  own `cursor` option: a listing retired between two pages would otherwise end the
  catalogue early. A cursor this API did not issue is a `400` rather than a silent first
  page.
- **A cursor names a place in one ordering and in no other**, so it travels with the `sort`
  it was issued under and handing it back under another is a `400` of its own. Changing
  what the catalogue is ordered by starts the pages again, which is what dropping the
  cursor does — a client that changes `sort` drops `cursor` with it.
- **The ordering, the cursor and the index are one decision.** Four values out of two keys,
  because the tiebreaker follows the direction of the key: `price ASC, id ASC` and
  `price DESC, id DESC` are exact reverses, so one btree read forwards and backwards
  answers both — two columns disagreeing about direction would need an index apiece. Hence
  two indexes rather than four (`created_at DESC, id DESC` and `price_per_night_cents, id`), both
  partial on `deleted_at IS NULL` — the condition every read of that table already carries,
  which keeps the retired rows out of the index that serves the catalogue. `@@index` can
  express neither the `WHERE` nor the direction, so they are raw-SQL migrations like the
  `EXCLUDE` constraint below.
- **The page starts with a seek, and that costs one redundant comparison.** `key > X OR
(key = X AND id > Y)` says exactly where the page begins, but Postgres cannot read a start
  position out of an `OR` — it would walk the index from the top and filter, so a page deep
  in the catalogue would cost what an offset costs. The `where` therefore also carries
  `key >= X`, which is implied by the `OR` and is the condition the index actually seeks
  on. A row comparison would say both at once; Prisma cannot spell one.
- **"Free for those nights" is the same predicate that refuses a booking.** The filter asks
  for listings with no stay that both holds its slot and overlaps the window, and both
  halves come from `BookingRepository`, so the catalogue and the transaction cannot
  disagree about what "taken" means. A lapsed hold holds nothing, whether or not the job
  that was to release it has run yet.
- **`GET /listings/:id/availability`** answers the same question for one listing and a
  window: the ranges already taken, whole rather than clipped to the window, so a calendar
  drawing its last day knows the nights continue. It decides nothing — `POST /bookings` is
  still refused, or not, inside the locking transaction.
- **The three reading routes are public.** A catalogue nobody may see before signing up is
  not a catalogue, and the frontend caches those answers in a store keyed by URL and shared
  between visitors, so a read that needed a session could not be cached at all. Nothing
  personal is in them.
- **The frontend caches them by what a write changes.** Each read carries a tag —
  the catalogue, one listing's row, its availability, its reviews — and the Server Action
  behind a write invalidates the tags it touched and nothing else: editing a listing
  refetches its row and the catalogue but no calendar, a booking its availability but not
  the row. A hold lapses with no request on the frontend's side, so the catalogue and the
  availability also expire after a minute, the interval of the sweep that releases holds.
- **A crawler reads the catalogue the way a person does.** The bare `/listings` is indexed
  and every search, ordering and cursor page is `noindex, follow`, so near-identical
  addresses do not compete with it; `sitemap.xml` names every listing with its `updatedAt`,
  since the pages past the first are not indexed. The catalogue carries an `ItemList` of the
  rows it drew as JSON-LD, a listing a `VacationRental` with its offer and rating, both a
  `BreadcrumbList`. Details are in "Metadata and structured data" of
  [apps/web/CLAUDE.md](../apps/web/CLAUDE.md).

## The stays list

`GET /bookings` is the second search of this API, and it is paged for a reason the
catalogue does not have: one of its scopes has no ceiling on it. A user's trips stay small
by themselves, their hosting is bounded by their listings, and an admin's scope is every
stay on the site.

| Parameter         | What it narrows                                                      |
| ----------------- | -------------------------------------------------------------------- |
| `side`            | a user's half: `GUEST` (the default, their trips) or `HOST`; admin — |
| `status`          | one of `PENDING_PAYMENT`, `CONFIRMED`, `CANCELLED`, `EXPIRED`        |
| `listingId`       | the stays taken against one listing                                  |
| `guestId`         | the stays one guest took                                             |
| `from`, `to`      | stays that overlap the window — both or neither, check-out exclusive |
| `sort`            | `newest` (the default), `oldest`, `checkInAsc`, `checkInDesc`        |
| `cursor`, `limit` | the page: a cursor from the previous answer, at most 50 rows         |

The answer is `{ items, nextCursor }`, the cursor is the same opaque keyset cursor the
catalogue issues, and it is refused the same way: one this API did not write, or one handed
back under another `sort`, is a `400` rather than a silent first page.

- **A filter narrows the scope; it never reaches around it.** What a caller may see is
  decided by their role inside the `where` — a user's own stays or the ones against their
  listings, as `side` picks, everything for an admin — and `guestId` is a filter on top of
  that rather than a way past it: on the guest's side it can only ever name themselves, and naming anybody else answers with
  the empty list it truthfully is. The repository `AND`s the scope with the filters instead
  of spreading them into one object, which is what makes that true of the one parameter
  that names the same column the scope does.
- **"Overlaps the window" is the predicate that refuses a booking.** `from`/`to` ask for the
  stays that touch those dates, which is the same half-open comparison the locking
  transaction makes — so the list and the rule behind it cannot disagree about what those
  dates mean.
- **Every status stays readable.** A cancelled or lapsed stay is a record its guest keeps,
  so nothing narrows these reads by status; `status` is a filter for whoever wants one, and
  the row says which of the four it is.
- **`status` reports the stored value, not the clock**, and for up to a minute those differ.
  A hold whose deadline has passed is released by a job and by the sweep behind it, so
  until one of them runs the row is still `PENDING_PAYMENT` — `?status=PENDING_PAYMENT`
  includes it and `?status=EXPIRED` does not. Its slot is already free either way: what
  the overlap check and the catalogue ask is "is this hold still holding", which reads
  `expires_at` rather than waiting for the write. The window is the sweep interval, one
  minute.
- **Four indexes, two per scope that has one** — `(created_at DESC, id DESC)` and
  `(from_date DESC, id DESC)`, each again behind `guest_id`. The tiebreaker follows the
  direction of the key, so one btree answers both directions, and none of them is partial:
  no predicate narrows this table the way `deleted_at IS NULL` narrows the listings, which
  is why they are declared on the model rather than in raw SQL. The owner's scope gets none
  of its own — it narrows by `listings.owner_id`, a column of another table — and what
  bounds it is that owner's listings rather than the site.

## Photos of listings

A listing has up to 12 photos in its host's order, and the first that can be shown is its cover: on the catalogue's cards, on the home page, in a shared link. The files are in a private bucket, and an upload never passes through the API or Vercel:

1. The form asks `POST /listings/:id/photos`, stating the file's type and size. The API counts the listing's photos under its lock, writes a `PENDING` row and answers with an address of the bucket's, good for one `PUT` of that type and that length within five minutes.
2. The browser sends the file there itself — three at a time, each with its progress — and says so with `POST /photos/:id/uploaded`.
3. A worker (the `photos` queue) reads the file and trusts nothing said about it: the format is read from the bytes, JPEG, PNG and WebP alone, at most 25 megapixels, and an interlaced picture of 16 bits a channel about half that, since it is held in memory whole. It turns the picture the way its EXIF says and writes it out again in five widths, 480, 672, 960, 1600 and 2880, as AVIF and WebP; one that would come out taller than 4,000 pixels or larger than 6.4 megapixels is shrunk to that, and what is transparent becomes white. What it writes carries none of the original's metadata, a phone's coordinates of the room among it. The original is then deleted.
4. The row becomes `READY`, or `FAILED` with a reason the form words, and the host's open tabs hear of it over the event stream (`listing.photo`). An open edit form also reads a photo being prepared again every few seconds, which is how an admin adding one learns of it.

Until then nobody but the host is told the photo exists. A guest's browser reads `/photos/<id>/<width>.<format>` on the site's own origin, a route handler that streams the file from the API's public read. Another photo is another id, so a browser keeps every answer for a year. The CDN in front of the site keeps it for a day and answers all but the first request of a region in it; nothing purges it, so a photo that is removed, or whose host's account is erased, can still be read by its own address for up to that day.

Removing a photo, erasing an account or reseeding writes the names of the objects to `photo_deletions` in the transaction that deletes the rows; a sweep, every minute, deletes them from the bucket and tries again when the bucket does not answer. The same sweep removes an upload nobody finished within an hour and picks up a photo whose job was lost. Retiring a listing keeps its photos, since a past stay still leads to it.

With no `STORAGE_*` variables there is no bucket: the form offers no upload, and every screen looks as if photos did not exist. How to set one up is in [Deployment](deployment.md#the-bucket-for-photos), what preparing a photo costs in [Development](development.md#photos).

## Setting up the maps key

The maps are optional: with `GOOGLE_MAPS_API_KEY` empty no Google script is loaded and every page falls back to text. A listing's exact point lives inside its private address; public reads carry `location`, a point the API draws at random within 400 m of it (`APPROXIMATE_LOCATION_RADIUS_M`) when the listing is created, and again only when the exact point moves out of that circle. The listing page draws that circle, and the stay page draws the exact point through the Maps Embed API wherever the address itself is shown. In the listing form the address is looked up with Places Autocomplete and its point set with a draggable pin; without a key the host types the coordinates. The catalogue stands beside a map of the page's listings (a third of the width to the list and, from 1536 px, a half with its cards in two columns, three from 2304 px), each a marker with its nightly price at its public point; on a desktop with `GOOGLE_MAPS_SIGNING_SECRET` set, up to a window of about 2885 × 1337 CSS pixels (a larger one would show the picture with grey bands around it, so it loads the live map at once), the map first stands as a signed Maps Static API picture at the camera the server works out, with the prices as the page's own buttons over it, and the live map replaces it when the pointer or the focus enters the map or a price is pressed, starting at the same camera — a visitor who only reads the list costs one static map load — four on a retina screen, which asks for the picture as tiles at its own density — and no dynamic one; one who reaches for the map costs both. Moving the map writes the area in view into the address as `bounds` (`south,west,north,east`), widened to a grid of 64 px at its zoom so a small pan asks the API nothing new, and the list follows it — without a key the parameter still filters, so a link carrying one answers the same.

Done once in Google Cloud by the owner of the deployment:

1. A billing account with a card — the key does not work without one. The demo stays inside the free monthly caps of each SKU (10,000 calls for Dynamic Maps, Static Maps and Places Autocomplete; the Maps Embed API is free without a cap).
2. Enable the Maps JavaScript API, Places API (New), Maps Embed API and Maps Static API.
3. Create a key restricted to those four APIs and to the HTTP referrers `https://staydesk.dev/*`, `http://localhost:3000/*` and the Vercel preview hostnames. Use the actual `WEB_PORT` in the localhost referrer if it differs from `3000`.
4. Set daily quotas well under the free caps (for instance 300 map loads, 300 static maps and 300 autocomplete sessions a day) and a budget alert at $1. In the Maps Static API's quotas, set "Unsigned requests" to 0, so a static map asked for without the signature is refused.
5. Copy the URL signing secret from the Maps Static API's credentials page ("URL signing secret") into `GOOGLE_MAPS_SIGNING_SECRET`. It stays on the server: the frontend signs each static map's address (`static-map-url.ts`) and hands the browser the signed address only. A signature never expires and the catalogue is public, so anyone can collect signed addresses — for any area, since the camera follows `bounds` — and ask for them again; it pins what a picture is (its size, scale, format, no markers), not how often it is drawn, and the daily quota of step 4 is what caps that. Without it the catalogue loads the live map at once, as it would without a static map at all.
6. Create a Map ID (JavaScript, vector) for `GOOGLE_MAPS_MAP_ID`. Without one the catalogue uses price buttons in map overlays, and the form uses the classic `google.maps.Marker`. Google has deprecated that pin and logs a warning where it is drawn. Every map is drawn raster whatever the Map ID says (`renderingType`), the kind the CSP was checked against.
7. Put the three variables on Vercel as runtime variables, like `STRIPE_PUBLISHABLE_KEY`, the signing secret as a sensitive one; the API needs none of them.

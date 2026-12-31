# apps/web — Next.js

## Architecture — Feature-Sliced Design

Routing belongs to Next.js, everything else to FSD. The `app/` folder at the root of the
application holds only what the framework demands — `layout.tsx`, `page.tsx`, later
`route.ts` and `middleware.ts` — and each of those files is a one-line re-export. All the
code lives in `src/`, and the two layers whose names Next.js has already taken are
prefixed, exactly as the FSD guide for Next.js prescribes: `app` → `_app`,
`pages` → `_pages`.

The tree itself is not copied here: `ls`/`find` over `apps/web/src` is always current, a
copy of it is not.

The rules of the methodology, as they apply here:

- **A layer imports downwards only**: `_app → _pages → features → entities → shared`.
  A slice never imports a sibling slice of its own layer either — two features that need
  the same thing push it down into `entities` or `shared`. Both halves are checked by
  Steiger, which runs inside `pnpm lint`, so a violation fails the check rather than
  review.
- **A slice is reached through its public API** — the `index.ts` at its root. The `imports`
  map of `package.json` resolves `#_pages/home` straight to `./src/_pages/home/index.ts`
  and nowhere else. Since the groups, the `*` of that mask also matches a path with a
  slash in it, so `#_pages/admin/overview/lib` would land on a segment's own `index.ts` —
  which is why each sliced layer maps its five segment names to `null`
  (`"#_pages/*/lib": null`). The more specific key wins, and `tsc`, Node and Turbopack all
  refuse the import as a module that does not exist. A key holds one `*`, so the map closes
  the path that ends in a segment and not one that goes past it
  (`#_pages/admin/overview/lib/foo`); that, and every relative walk into a sibling, is
  Steiger's to refuse (`no-public-api-sidestep`). A segment of a slice has no `index.ts` of
  its own — only the segments of `_app` and `shared` do.
- **Steiger reads imports, not re-exports.** An `export { … } from "…"` or `export * from`
  is not checked at all — not the layer, not the public API — so it is how a slice's
  `index.ts` names its own files and nothing else. Reaching another slice is an `import`,
  where the check can see it.
- **Pages are grouped by the segment of their route** once it is shared: `_pages/admin/*`
  holds the `/admin` screens, `_pages/dashboard/*` the `/dashboard` ones, and
  `_pages/listings/*`, `_pages/messages/*` and `_pages/bookings/*` a list and the row it opens. Inside a group
  a slice is named by the rest of its route, and `overview` is the group's own root in
  each — `/admin`, `/dashboard`, `/listings`, `/messages` themselves. A bare `[id]` is
  named by what it opens: `listings/listing`, `messages/conversation`, `bookings/booking`, as `/admin/users/[id]`
  is `admin/user`. The group already says whose screen it is, so the files inside do not
  repeat it: `admin/users/ui/users-page.tsx`, not `admin-users-page.tsx`, and
  `messages/overview/ui/conversations-page.tsx`, not `messages-page.tsx`. Two groups have no shared segment and share a purpose
  instead: `_pages/auth` — `/login` and `/register`, the way into a session — and
  `_pages/fallback` — `error` and `not-found`, which have no route of their own and are
  drawn in place of a page that could not be. A group is a plain folder — no `index.ts`,
  no code of its own — so a page in it is reached as `#_pages/admin/users` through the
  same `imports` map, and what two pages of a group share moves down a layer like anything
  else. Steiger's `excessive-slicing` caps a layer at 20 ungrouped slices; grouping is the
  answer only where the routes already form one or a purpose does. Pages with nothing in
  common (`profile`, `notifications`) stay flat, and if the flat list outgrows the cap
  anyway the rule is switched off for `_pages` with the reason written down — a layer
  that maps routes one to one grows with the product, and a group invented to satisfy a
  counter is worse than none.
- **Pages first.** New code goes into the slice of the page that uses it and moves down a
  layer only once a second page actually uses it — not because it looks reusable. Steiger
  enforces the same rule from the other side: a feature or an entity with a single consumer
  is reported as an `insignificant-slice`.
- **Inside a slice the paths are relative** (`./ui/home-page`, `../styles/globals.css`).
  That includes `shared`, where the segments reach each other as `../config` — the alias
  is for crossing a layer, not for walking around inside one.
- **Segments name the nature of the code, not its type**: `ui/` markup, `api/` requests to
  the backend, `model/` state and pure logic, `lib/` helpers of the slice, `config/`
  constants. A slice grows a segment when it needs one; empty folders are not created up
  front, and neither are empty layers — `features/` and `entities/` appear with their first
  slice. Those five names are the whole list: a sixth is added to the `null` keys of the
  `imports` map for every sliced layer in the change that introduces it, or the map stops
  guarding it.
- **`_app` and `shared` are sliceless**: their direct children are segments, not slices,
  and each segment carries the `index.ts` (`#_app/layout`, `#shared/api`). The app layer
  has no `ui` segment — markup belongs to a page, and what the shell itself renders is the
  `layout` segment.
- **A new layer is added to the `imports` map** of `apps/web/package.json` in the change
  that creates it, or nothing can import it — a sliced one with its five segment keys
  mapped to `null`. Steiger needs no such registration: it knows
  the canonical layer names and guards a new one from its first file.

Where a new piece of code goes:

| What it is                                                      | Where                                        |
| --------------------------------------------------------------- | -------------------------------------------- |
| Used by one page: a block, a form, a fetch, a piece of state    | `_pages/<slice>` or `_pages/<group>/<slice>` |
| The same user action, now run by a second page                  | `features/`                                  |
| The same domain model, now needed by a second page or feature   | `entities/`                                  |
| CRUD over a resource, the transport, config, a domain-free tool | `shared/`                                    |
| The frame around every page: providers, layout, fonts, tokens   | `_app/`                                      |

CRUD is infrastructure rather than a domain model, so `bookingsApi` sits in `shared/api`
next to the transport it uses. An entity slice holds one of two things, and only once a
second consumer needs it: a model with rules of its own (`describeNotification`, the role
labels), or the way one domain object is drawn wherever two screens draw it
(`ListingCard`, `ReviewCard`). The second kind draws the object and nothing it does not
own: what may be done to it, and where that leads, is handed over by the screen — a slot
(`action`, `actions`) or a target (`editHref`) — because only the screen knows who is
looking. A card that imports a feature, or decides a route or a role by itself, is a
composition of a page and stays there.

### The methodology itself

The rules above are this repository's reading of FSD; the methodology in full is not
copied into them. Two sources carry it, and both are meant to be reached for rather than
remembered:

- `.claude/skills/feature-sliced-design/` — the official FSD skill (v2.1), vendored from
  [feature-sliced/skills](https://github.com/feature-sliced/skills). `SKILL.md` is the
  decision framework; `references/` is loaded on demand — `layer-structure.md`,
  `cross-import-patterns.md`, `excessive-entities.md`, `asset-handling.md`,
  `migration-guide.md`, `framework-integration.md`, `practical-examples.md`.
- The documentation as one plain-text file, for a question the skill does not answer:
  <https://feature-sliced.design/llms-small.txt> (abridged) and
  <https://feature-sliced.design/llms-full.txt> (complete); the index of both is
  <https://feature-sliced.design/llms.txt>. Fetch it, do not vendor it — it is ~300 KB and
  goes stale the moment it is committed.

Where the two disagree, **this file wins** — it describes decisions already taken here,
with the linter configured to match. The three that come up:

- **`widgets/`.** v2.1 discourages adopting the layer, and this repository does not: the
  name appears nowhere — not in the `imports` map, not in the tree. A composition specific
  to one screen stays in its page; the frame around every screen is `_app`.
- **Extraction.** "Start simple, extract when needed" holds literally —
  `fsd/insignificant-slice` is on and a slice appears the day a second consumer does, not
  the day it looks reusable. `features/save-listing` is the whole of that layer so far, and
  it was written the moment the second screen needed the form; `entities/user` appeared
  the day the account's own page became the second reader of the role labels.
- **Aliases.** The skill writes `@/features/auth`; here it is `#features/auth`, the
  `imports` map of `package.json`. The mechanism differs, the rule it enforces does not.

## Components

- A **Server Component** by default. Add `"use client"` only when state hooks, effects,
  browser APIs or event handlers are genuinely needed.
- Put the `"use client"` directive as low in the tree as possible: on the specific
  interactive component, not on the page that composes it.
- Components in `packages/ui` that need interactivity mark themselves with `"use client"`
  (like `src/components/sonner.tsx`) — the page then stays server-rendered. A primitive
  that only composes a Base UI part (`src/components/button.tsx`) needs no directive: the
  directive already sits in the Base UI sources.
- Components are arrow functions with an explicit props type — the style of
  `src/_app/layout/theme-toggle.tsx`. The `export default` a route needs is
  produced by the re-export in `app/`, so nothing inside `src/` has a default export.
- A file of the `ui/` segment is named after what it renders (`home-page.tsx`,
  `theme-toggle.tsx`), and the component inside it carries the same name.
- A file has one main component. A small helper only that component draws — a dialog's
  form, a list's row, a skeleton — stays below it, unexported. It moves to a file of its own
  once another file imports it, once it has state or logic of its own that stands apart from
  the main component's, or once the file grows past some 250 lines and is hard to read for
  it. The length alone is no reason: a long component with too much logic wants a hook.

## The shell

The frame around every page is `_app/layout`, and it is a sidebar beside the content
rather than a row of links above it: the navigation grew a section per role, and a header
is the wrong shape for a list that keeps growing.

- **`AppShell` reads the session once, for the whole frame.** The sidebar, the sheet
  behind the menu button and the header all render differently for a signed-in visitor,
  and each of them reading `/auth/me` would be three round trips for one answer — the
  transport gives up Next's per-render memoization in exchange for its timeout (see
  `http-client.ts`), so nothing collapses them by itself. What the shell asks for is
  handed down as a prop.
- **`currentUser()` is memoized on top of that** (`cache()` from React, in `shared/api`),
  which is what keeps the page under the shell from asking a fourth time. It takes no
  `ReadOptions`, unlike every other read of that segment: the session is personal, so
  `no-store` is the only answer a call site could give — and a function with no arguments
  is one `cache()` can key.
- **The footer is the portfolio's signature, and it does not repeat the navigation.** It
  says that this is a portfolio project with Stripe in test mode, names the stack in one
  line and links to `/readme`, to the source and to the author beside a copyright. It takes
  no session: a second list of links next to the sidebar's is a second set of role rules to
  drift, so it offers no section of the marketplace. Every fact in it is a constant of
  `shared/config/site.ts` (`TECH_STACK`, `REPOSITORY_URL`, `AUTHOR_NAME`, `AUTHOR_URL`), so
  changing who signs it or what it names is an edit there and not in the markup. It stays two lines tall on a desktop — it
  is on every page, the signed-in ones included.
- **One list of links, drawn twice** (`navigation.ts`): the sidebar from `xl` up, the
  sheet below it. Two lists would be two sets of role rules to keep in step, and those are
  exactly the rules that drift. It offers, it does not permit — every section behind a
  link answers the same way with or without one.
- **The icons are imported by both sides rather than passed between them.** A component is
  not data and cannot cross the RSC boundary, so `nav-links.tsx` computes the list itself
  from the plain `User` the server hands it. What it needs the client for is `usePathname`
  — which link is current is the one thing a server render cannot know about itself.
- **Signing out belongs to the shell**, which is why `LogoutButton` is a feature rather
  than a piece of the profile page: the account panel at the foot of the navigation runs
  it, and so does `/profile`. Why it is a browser call and not a Server Action is in "The
  session" below, and has not changed.
- **Nothing a stranger's first load reaches evaluates a zod schema.** The shell is on
  every page, so whatever its client components import is downloaded by every visitor —
  and zod with date-fns was 140 KB of it while a stranger's shell parses nothing. The
  roads it took were all one import deep: `ROUTES` naming `Role`, which used to be
  `roleSchema.enum`; `TimeZoneCookie` reaching the time zone rules beside the check-in
  schemas; `refreshSession` living in the transport that imports the contract; the
  account panel's `LogoutButton`, inside the sheet, a Client Component; the badges'
  `useServerEvents` importing the stream that parses events. So the enums the browser
  needs as values are plain objects in `@repo/contracts` (`enums.ts`) the schemas are
  built from, the zone rules are a module of their own on both sides (`time-zone.ts`),
  the refresh is a bare `fetch` (`session-refresh.ts`), the logout button is loaded with
  `next/dynamic` (`account-logout.tsx`), and the stream is imported when its first
  listener mounts. `ROUTES` gets notification links from a schema-free module in
  `@repo/contracts`. The catalogue keeps to the same rule: `CURRENCY`
  (`currency.ts`) and what its screen reads of the search (`listing-search.ts`) are
  schema-free modules of `@repo/contracts`, the transport's two errors are apart from it
  (`shared/api/errors.ts`), because the form helpers of `shared/lib` tell them apart by
  class, and "Show more stays" imports the transport and the page's schema when it has a
  page to read (`more-stays.ts`). So does a listing's page (signed in, the header's
  notifications still bring zod, as on every page): the rules
  its forms quote a stay by are schema-free modules of `@repo/contracts` (`stay-price.ts`,
  `cancellation-terms.ts`, `check-in-moment.ts`, `cents.ts`), the bounds it draws are in
  `limits.ts`, "Show more reviews" imports what reads a batch (`older-reviews.ts`), and the
  booking form and the question to the host hand `useActionForm` a `deferSchema`
  (`model/form-schemas.ts`). The `#shared/*` barrels cost nothing there — Turbopack drops what a
  page does not use, and measured, the first load of `/` came out byte for byte the same
  as with each file imported directly. A new import into the shell is checked with a
  production build and the scripts Chrome requests for `/`.

## Data and API

- **Every call to the API goes through `src/shared/api`.** No `fetch` to the backend from a
  component or a page: the transport — the base URL, the two errors, the parse of the
  answer — is written down once in `http-client.ts`. The one `fetch` beside it is the
  session refresh (`session-refresh.ts`), which the shell runs on every page and which
  must not import the schemas the transport does: it calls `BFF_BASE_PATH` itself, since
  it only ever runs in the browser, shares the timeout through `shared/config`
  (`REQUEST_TIMEOUT_MS`), and reads the answer's status and type rather than its body.
- **The routes live next to it, one file per resource**: `shared/api/bookings.ts` writes
  down method, path and the schema of the answer for each of them. A new endpoint means a
  new method there, a new resource means a sibling file — never a `fetch` at the call site.
- **A query string is built there too, and it is sorted** (`queryString` in
  `http-client.ts`, used by `listingsApi.page` and `bookingsApi.page`). The URL is the key
  the Data Cache stores an answer under, so two callers asking the same question have to
  produce the same one or each of them warms an entry the other never reads. An absent
  filter is left out rather than sent empty. It lives with the transport rather than beside
  one resource because both paged reads spell it, and a second copy would be a second set
  of decisions about the blank and the ordering of the parameters.
- **A paged read answers a page, not a list**: `listingsApi.page` and `bookingsApi.page`
  both return `{ items, nextCursor }`, and the cursor is opaque here as well — it is handed
  back untouched, never taken apart. A `400` on a read that carried one is the only status
  either page slice recovers from, and it means the value in the URL was typed rather than
  followed.
- **The public API of the segment is the resource, not the transport**: `shared/api`
  exports `bookingsApi` and the two errors, while `apiRequest` stays inside it. A call
  site that cannot reach the transport cannot spell a path of its own.
- **The segment crosses the client/server boundary, and that is a constraint on how it is
  written.** One `index.ts` serves both sides, and both sides genuinely need it: a Server
  Action reaches `authApi.login`, a client component reaches `refreshSession` and
  `authApi.logout`. So a server-only module in here is not free to say so — a static
  `next/headers`, or an `import "server-only"`, puts the whole barrel in a client module
  graph that refuses to bundle it. **Reach `next/headers` through `await import(...)`**,
  as `http-client.ts` and `session-cookies.ts` do, and keep the reason next to it.

  A build that fails because someone made that import static is the rule working, not a
  bug to route around: what it is saying is that server-only code has been added to a
  module a client component reaches.

  Splitting the segment in two along that line has been considered and rejected. It buys
  little: `bookings.ts` is already tree-shaken out of the browser, the BFF and `apiOrigin()`
  never cross at all, and what does cross — `auth.ts` with the cookie mirroring behind it —
  crosses because a client component imports `authApi`, which a split barrel would not
  change. Measured, it is on the order of a kilobyte, and a lazy import made the bundle
  larger rather than smaller. The cost would be a segment named after where its code runs
  rather than after what it is, which is not how a segment is named here.

- **The base URL depends on which side is asking**, and `baseUrl()` in `http-client.ts` is
  the only place that knows: the browser calls `BFF_BASE_PATH` on this origin, a server
  render calls `apiOrigin()` and reaches Nest directly. Routing a server render through
  this server's own route handler would buy a second hop and nothing else.
- **The session travels differently on each of those two paths, and neither is a concern
  of a call site.** In the browser it is a first-party cookie of this origin, so
  `credentials: "same-origin"` is all it takes. A server render has no cookie jar at all,
  so `http-client.ts` copies the access cookie out of the request Next.js is answering
  (`next/headers`) — in the transport, never at the call site. It does that only for an
  uncached read: the answer to a cached one goes into the Data Cache under its URL and is
  served to whoever asks next, so a personal credential must not reach it. That also keeps
  a read which needs no session out of `cookies()`, and with it out of dynamic rendering.
- **The client address travels with it, and for a reason that is easy to miss.** A Server
  Action and a server render are the one path that does not go through the BFF, so the
  `x-forwarded-for` the proxy forwards is never written for them. Without it the API sees
  every visitor arriving from this server's single address and buckets them together —
  which would turn the limit of 10 a minute on `/auth/login` into a limit for the whole
  site, and the 120 a route allows into a ceiling on page views. `serverHeaders` passes the
  header on rather than inventing it: what the platform in front of this server states is
  the truth, and an absent header means there is nothing in front to state it.
- **A 401 in the browser is worth one refresh and one replay**, and the transport spends
  both without the call site knowing. `retryOnUnauthorized: false` is what switches it off
  for the routes of the session itself — see "The session" below.
- **The transport gives up after ten seconds** (`AbortSignal.timeout`, or the `timeoutMs` a
  route known to wait on Stripe names — opening a payout account) instead of holding
  a render open for the five minutes undici allows; the abort arrives as
  `ApiUnreachableError`. The signal costs Next's per-render memoization — the Data Cache,
  which `read` decides, is untouched.
- The client throws two errors (`shared/api/errors.ts`) and nothing else swallows the rest: `ApiUnreachableError`
  (the API never answered) and `ApiResponseError` (a non-2xx answer; `issues` carries the
  per-field validation problems from `apiErrorSchema`). Anything else — a `ZodError` above
  all — is a drift from the contract and has to propagate.
- Response types and request schemas come from `@repo/contracts`. Do not describe the shape
  of a response by hand — that is the main source of drift from the backend.
- **A calendar day is a `YYYY-MM-DD` string, and `shared/lib/dates/dates.ts` is the only place
  that turns one into an instant.** Midnight UTC is what each of them names, the instant a
  review compares by. A date price is bounded by the earliest today of any zone
  (`earliestToday`) instead, which the listing form is handed as `earliest`: tonight west
  of Greenwich is still sold after midnight UTC, and its price has to survive a save. The
  catalogue's date boxes start at the same day, so that night can be searched for. Which
  check-in day is already gone is the listing's to say rather than UTC's
  (`isCheckInDayPast`): the listing page reads its today (`stayDay`) and hands it to the
  calendar and the form, whose schema checks the same day (`createBookingSchemaIn`).
  Parsing one into the runtime's own zone moves a stay by a day for anybody west of
  Greenwich and makes the server and the browser disagree about the same string — which
  React reports as a hydration error rather than as the bug it is. For the same reason
  "today" is computed on the server and handed to a client component as a prop instead of
  being read on both sides.
- **Which clock a moment is stated on depends on what it is about, and there are three
  answers.** Each is written out by `Intl` with the zone named rather than read in the
  runtime's own, so the server and the browser render it alike.
  - **A stay's moments are on its listing's clock.** Every date of a cancellation or a
    refund — the windows of a schedule, the sentence over "Cancel", when a stay was
    cancelled or ended early, an admin's partial refunds under it — is measured from the
    moment of check-in (`checkInInstant`, the stay's `timeZone` and `checkInTime`), so it is
    stated in that zone with its name after it (`formatMomentIn`, `windowEnd`). A guest
    reading "Cancel before 18:00" beside a 15:00 check-in in their own zone would not know
    where the 18:00 came from. `CancellationTerms` states the check-in beside the windows.
    Whether "Cancel" and "End stay early" are offered is decided at that moment too, from
    the server's `now`. The zone is the API's to check: a response carries it as stored
    (`storedTimeZoneSchema`), under IANA's name of today, which a browser with older zone
    data may not know. Every conversion therefore reads it through `runtimeTimeZone` from
    the contract — the rules do inside it, and so does `formatMomentIn` — which falls back
    to the older name IANA keeps as a link (`Europe/Kiev` for `Europe/Kyiv`), while the
    text still names the stored zone. Nothing here passes a stored zone to `tz()` or
    `Intl` directly. A zone newer than the browser's data altogether is the one case left:
    `formatMomentIn` states such a moment in UTC, named as such, but the rules refuse the
    zone (`RangeError`), so a page computing a schedule in it fails.
  - **An account's moments are on the reader's clock**: the notices, the messages,
    "Blocked since", a host's fees, the admin's lists, and a hold's deadline, which is about
    the guest paying in the next fifteen minutes rather than about the place. Nothing gives
    them a place of their own, so the reader's zone is the right one, and a server render
    does not know it by itself: the browser writes it into a cookie (`TimeZoneCookie` in
    the shell, whenever it is missing or differs, refreshing a signed-in render once), and
    a page reads it through `readerTimeZone()` — checked by `canonicalTimeZone`, plus the
    fixed offsets a reader's clock may be on and a listing's may not (`Etc/GMT-3`, named
    `UTC+3`), UTC before the first write — and hands it down as a prop to whatever states
    such a moment (`formatMomentIn`), or the day of one ("Joined", `formatDate`), so both
    sides render the same text. **Only a page that is personal already reads it**:
    `cookies()` makes a render dynamic, and the public cached reads — the catalogue, a
    listing, its reviews — must not depend on it; a review's date is UTC's for that
    reason. A list drawn only in a browser — the bell's popup, read when it opens — uses
    `browserTimeZone()` instead. A hold's deadline also counts down beside the time
    (`HoldDeadline`), from the server's `now` and then the browser's clock.
  - **A calendar day has no zone at all** — a check-in, a check-out, "today" in a date box,
    `isReviewable` — and is never converted into one (see the rule above): 1 December in
    Honolulu is not 2 December anywhere.
- **A count and the noun beside it agree in one place** (`shared/lib/plural.ts`).
  `countOf(nights, "night")` is what a screen writes; the comparison itself is spelled
  once. Four labels across three screens said it inline, and each of them was a place for
  a singular to be missed — the same argument as the formatter below. The irregular form
  is an argument rather than a guess, and the function is where `Intl.PluralRules` goes
  when i18n arrives.
- **Money travels in cents and is shown in the currency, and `shared/lib/money/money.ts` is the
  only edge between the two.** Every amount the contract carries is a branded `Cents`
  whose field says so (`amountCents`, `pricePerNightCents`); `formatMoney(cents, currency)`
  is the way out — the decimals come from `Intl` for the currency rather than an assumed
  hundred, and the locale is named so the server and the browser agree on the separators —
  and `centsFromInput(text)` the way back in, shifting the digits of `120.35` rather than
  multiplying, so it is `12035` and not `12034.999999999998`. A plain number cannot reach a
  `Cents` parameter, so a dollar figure where cents are meant does not compile. A booking
  is formatted in its own `currency`, and so is a notice's amount (the notice copies the
  stay's); a listing's prices in `CURRENCY`. Nothing else in the app multiplies or divides
  an amount by a hundred.
- **A box that takes a price holds the text as typed**, and the schema converts it: the
  listing form runs `listingFormSchema` (`features/save-listing/model`), which turns each
  price into cents and pipes into `createListingSchema`, so every rule and every word is
  still the contract's and the action is handed cents. The boxes keep the contract's names,
  so a refusal from either side lands under the right one. The catalogue's filters are
  `?minPrice=100` in the currency — a link a person can read — and `parseListingQuery`
  (`features/listing-search`) asks the contract for `minPriceCents`, putting its refusals
  back under `minPrice`.
- The error body is part of the contract too (`apiErrorSchema`): do not read
  `message`/`errors` out of an `unknown` body by hand.
  `ApiResponseError.code` (an `ErrorCode`, `UNKNOWN_ERROR` for a code this build has no word for
  or an answer outside the contract), its `params` (what the rule knew — parsed by whoever
  reads them, as untrusted as the rest of the body: `openMattersParamsSchema` for what keeps
  an account from being deleted) and each issue's `code`/`params` carry the rule that
  refused, for a client that words it itself; the interface still shows `message`, which is
  the English fallback. Where one status has several reasons, the code decides, not the
  status: a slice keeps its checks in `model/*-refusal.ts` as one-liners over
  `refusedWith` from `#shared/api` (`isDatesUnavailable`, `isBeingOpened`,
  `mayHaveReleasedClaim`), which is `false` for `UNKNOWN_ERROR`, so an answer this
  build cannot name is never acted on. A route whose slice carries no codes yet is
  still read by its status.
- Parse the API response with a schema (`bookingListSchema.parse(...)`) instead of casting
  with `as`: a mismatch with the contract has to fail immediately and loudly.
- Validate a submitted form with the same schema that validates the request in Nest
  (`createBookingSchema.safeParse(...)`), in the Server Action that receives it. Do not
  write duplicate rules in the component.
- The backend address is `process.env.API_ORIGIN` only, read through `apiOrigin()` in
  `shared/config/api-url.ts`. Do not hardcode `http://localhost:3001`.
- The variable is read on the server and on demand. It is not `NEXT_PUBLIC_`, because the
  browser has no use for it any more: nothing reaches the API except through the BFF. So
  it is not inlined at `next build`, it does not belong to the environment of the build,
  and changing the address is a restart rather than a rebuild. There is still no fallback
  — an unset value fails the request with its own name in the message.
- Server-side fetches carry an explicit `cache`/`next.revalidate`; do not silently rely on
  the default. The read methods take those options as a required argument, so the decision
  stays at the call site.

## The BFF

The browser never talks to Nest. It calls `/api/...` on this origin, and
`app/api/[...path]/route.ts` — one line over `src/_app/bff` — forwards the request. A
server render is the exception and goes direct, because it has no cookie to worry about.

The reason is the session. `apps/web` deploys to Vercel and `apps/api` to Railway, which
are different sites however the domains are arranged, and a preview deployment on a
throwaway `*.vercel.app` hostname is a different site again. A cookie that has to cross
that boundary needs `SameSite=None`, which Safari's tracking prevention drops and the
other browsers are following. Behind the proxy the question does not arise.

- **It decides nothing.** Authentication, authorization and validation stay in Nest. What
  the handler does is forward a request and re-scope two cookies; a rule that appears in
  it is a rule in the wrong place. The two answers it gives on its own — a refresh with no
  session cookie at all, and who this browser's push belongs to, both below — are not
  rules: the first the API could only refuse, the second is a hint read off a cookie.
- **The session is taken over, not passed through** (`shared/api/session-cookies.ts`). The
  API still answers with `Set-Cookie` for its own host; the proxy drops those headers and
  writes the same two tokens again for this origin. `Max-Age` is copied rather than
  re-decided, so `JWT_ACCESS_TTL` and `JWT_REFRESH_TTL` keep one owner.
- **The scopes are the API's, translated**: `access_token` to `/` and `refresh_token` to
  `/api/auth`. So a request for a page carries the access token and a request to
  `/api/bookings` does not carry the credential that mints sessions — the same property
  the API's own scopes buy, on this origin.
- **`SameSite=Lax` is still the CSRF defence** it was before, and it is now the only one:
  the proxy shares an origin with the pages, so nothing else stands between another site
  and a state-changing request. A cross-site POST carries no `lax` cookie, which is what
  closes it.
- **Upstream headers are an allow-list, not a deny-list** (`FORWARDED_HEADERS`). The
  cookie header is rebuilt from the two names of the contract, so the API is handed the
  session and nothing else this origin has collected.
- **`x-forwarded-for` is forwarded on purpose, and forwarded rather than appended to.**
  The API's rate limiter buckets by client address, and without it every visitor would
  arrive from this server's address and share one bucket. What this handler does not do is
  add an entry of its own, so it is not itself a hop `TRUST_PROXY` counts — the entry that
  appears comes from the proxy in front of the API, which sees this server as an ordinary
  client. The API reads the header from the right, so an invented value always sits
  further left than the entries it trusts, and the only way to make it forgeable is to set
  `TRUST_PROXY` higher than the number of proxies that really append.
- **Every request is named here, and the name travels both ways.** The handler mints an
  id for every request (`REQUEST_ID_HEADER` of `@repo/contracts`), sends it upstream,
  where the API adopts it, sets it on the answer — the `502` and `500` the handler writes
  itself included — and logs a line of its own with it (`_app/bff/request-log.ts`): JSON
  in production in the shape of the API's pino-http line, a short line otherwise, written
  in a `finally` so a throw is logged too. What made the proxy fail — a throw, an unset
  `API_ORIGIN` behind its `500` — goes into that line as `err`, pino's shape, never into a
  second line beside it nor into the answer. An `x-request-id` the browser sent is dropped,
  however well-formed: this is the edge, the browser reads the id off the answer and has
  no use for naming its requests, and a kept one would let anybody file a request under
  somebody else's id in both logs. Vercel's `x-vercel-id` goes into the line as
  `vercelId`, to find the request in the platform's logs — beside the id, never as it,
  since nothing documents that Vercel replaces one a client sent, and for the same reason
  only in the shape the API asks of an id it adopts (`REQUEST_ID_PATTERN` of
  `@repo/contracts`, as is the `CLIENT_CLOSED_REQUEST` both log). The path is logged
  without its query, a browser that left as `499` with `aborted: true` as the API marks
  it, an event stream once its headers arrive. A server render, which goes direct, is not
  named here; the API mints its id.
- **A refresh with no session cookie at all is answered here, with a 204**
  (`isRefreshWithoutSession` in `api-proxy.ts`). The shell asks once per visit on behalf of
  every stranger, and the API's 401 is what the browser logs as a console error and
  Lighthouse reports on every public page. A 204 is not JSON, which `refreshSession`
  already reads as "nothing restored". An access cookie without its refresh cookie still
  goes to the API: its refused refresh clears the leftover, which `proxy.ts` would
  otherwise keep reading as a session.
- **Who this browser's push belongs to is answered here too** (`GET /api/push/device-owner`,
  its own route beside the catch-all, over `_app/bff/push-device-owner.ts`). The service
  worker asks it before showing a push and has no session of its own to ask the API with.
  The answer is a hint and nothing more: an HttpOnly `staydesk_push_account` cookie
  (`pushDeviceAccount` in `shared/api/session-cookies.ts`) that the cookie mirroring writes
  from the subject of every access token it issues on this origin and deletes with the
  access token whenever the API clears it, so it lives past an access token's fifteen
  minutes and dies with a sign-out or a refused refresh. A browser with a session from before the hint existed gets one from
  `/auth/me` on its first ask. It authorizes nothing — every request of the account still
  goes through the API's guard — and the subject is read without checking the token's
  signature, which only the API can do: the token is the one the API's own answer has just
  handed over.
- **The API's answer headers are passed on, all but the hop's own and two more**: its
  `Set-Cookie`, re-issued above, and its `Strict-Transport-Security`. The API sends Helmet's
  headers; the rest of them are harmless on a JSON answer, but HSTS with `includeSubDomains`
  would decide HTTPS for every subdomain of wherever this application is deployed, and that
  is this origin's hosting to say. Vercel says it already: `includeSubDomains; preload` on
  `*.vercel.app`, a plain two-year `max-age` on a custom domain, which is why no HSTS of
  this application's own is set either.
- Three things follow for free, and each of them removed a deployment concern: there is no
  CORS left to configure, `AUTH_COOKIE_DOMAIN` stops being a problem of the frontend, and
  the address of the API stops being a build-time constant in the bundle.

### Photos of listings

- **`/photos/[id]/[file]` is a route of its own, not a path of the BFF** (`_app/bff/photo.ts`
  over `photoResponse` of `shared/api`). The BFF answers one person and buffers; this answers
  everybody alike, streams, and is kept by the CDN for a day (a removed photo is purged by
  nothing, so that day is the longest it outlives its removal there) — a success only, since a refusal
  that was cached would hide a photo that becomes ready a second later. The proxy's matcher
  leaves `photos/` out: a picture needs neither a session nor a policy.
- **Not `next/image`.** The widths are made once by the API (`PHOTO_WIDTHS`), so
  `ListingPhoto` (`entities/listing`) is a plain `<picture>`; it takes `sizes` from whoever
  knows how wide the box is, and `priority` is for the one picture a screen opens on. A box
  always has its shape before its picture.
- **An upload goes past this server.** `features/listing-photos` sends the file to the bucket's
  own origin, which `STORAGE_UPLOAD_ORIGIN` names and the policy of every page admits in
  `connect-src`; with the variable empty the card is not drawn. The card is no part of the
  listing's form: a photo is saved the moment it is uploaded, moved or removed.
- **The card reads its photos again while one is being prepared, or uploaded elsewhere**
  (`lib/photo-polling.ts`): `listing.photo` goes to the listing's host alone, and an admin
  has the same card. This tab's own upload reports by itself and is not asked about. Every read goes through `PhotoReads`, which waits for a write under way
  and asks again after a change, or an old order would come back over the one just saved.
- **The card's Server Actions go through `withSession`**: the edit screen outlives an access
  token, and an action then meets the redirect of `proxy.ts` with no 401 for the transport to
  react to. It renews the session and calls once more, so only an action that may run twice
  goes through it.
- **Those actions draw the page again under the open form**, so `ListingForm` keeps the
  listing it was opened with. A newer `updatedAt` beside the old boxes would carry a stale
  save past `LISTING_CHANGED`.
- **Cards show covers together or not at all** (`coversOf`): one cover in the list gives every
  card the box, and a deployment without photos keeps the cards it had. Their `sizes` end in
  `PHONE_COVER_SIZES`, which understates the width on a dense phone screen so that it takes
  the 960 file, and the gallery's row does the same through `DENSE_PHONE_SIZES`; the viewer
  states its own in full. The share in it is fitted to `PHOTO_WIDTHS`: a width added or changed
  between 480 and 1600 means working it out again.
- **The viewer of a listing's photos is a carousel, the page around it is not.** The row a
  phone swipes and the grid of a wide screen are CSS; `photo-carousel.tsx` is the one user of
  `@repo/ui/components/carousel` (Embla), and its script is asked for once the pointer or the
  focus reaches the photos. The viewer around it is in the page's bundle and works without it,
  a photo at a time by the buttons and the arrow keys, so a slow or failed load costs only the
  swipe. That is why it is a plain `import()` and not `next/dynamic`, which throws a failed
  load at the error boundary and never tries it again. Every slide is in the document, and `preload` of `ListingPhoto` fetches the
  two beside the current one: a lazy picture outside the frame is not loaded until it is
  turned to. While the page is pinched in, `watchDrag` refuses the drag and `touch-action` lets
  one finger move across the photo: either alone leaves the zoomed photo stuck.

## The session

Two cookie scopes shape everything below: the access token is scoped to `/` and the
refresh token to `/api/auth`. So a page render sees a visitor's access token and never
their refresh token, and only the browser can turn an expired session into a live one.

- **`proxy.ts` is a gate, not the check.** For a protected route it answers one question —
  is there an access cookie — and redirects to `/login?next=…` when there is not. It cannot do more: the
  cookie is httpOnly and only the API holds the secret that would verify it. The page
  behind it therefore still reads `/auth/me` and still handles a 401.
- **The matcher is a literal in `proxy.ts`, and it is every page.** Next.js parses it out
  of that file while building, before any import is evaluated, so it cannot name `ROUTES`.
  It covers every page because every page carries the Content-Security-Policy and its
  nonce (below); which pages a stranger is sent away from is `PROTECTED` in
  `src/_app/proxy/proxy.ts`. A new protected route is a line there.
- **A page with nothing to show a stranger calls `requireUser(next)`**, not `currentUser`
  followed by a `redirect` of its own. Where to come back to is an argument because a
  server render is not told its own path.
- **An expired access token is not a signed-out user**, and the transport is what knows
  the difference: a 401 in the browser buys one `/auth/refresh` and one replay of the
  request that failed. Only the browser, because it is the only side ever handed a refresh
  token.
- **One refresh at a time, for the whole browser.** Rotation burns the token it is given,
  so several tabs waking up together would queue up spending each other's successors. A
  module-level promise collapses that within a tab and `navigator.locks` — the only mutex
  a browser has that spans its tabs — collapses it across them; a mark in `localStorage`
  lets the tab that waited skip a rotation the winner has just performed. It lives beside
  the transport (`shared/api/session-refresh.ts`) rather than with the other session routes
  because the transport is what has to spend it in the middle of somebody else's request —
  and in a module of its own, a bare `fetch` with no schema, because the shell runs it on
  every page (see "The shell" on keeping zod out of a stranger's first load).
- **That mark is read before the wait and compared after it**, never trusted on its own.
  It is not evidence that a rotation happened recently — it is evidence that one happened
  _while this call was queued_, and only the second reading survives a logout: cookies are
  thrown away without the mark going with them, so a mark believed on age alone would
  report a session that no longer exists, and the login page would bounce off `/profile`
  and back for as long as the mark looked fresh. For the same reason its value is a token
  rather than a time: it is only ever compared for equality.
- **`retryOnUnauthorized: false` on the routes of the session itself.** A 401 from
  `/auth/login` is a wrong password and from `/auth/refresh` a dead session: refreshing
  and trying again would be nonsense in the first case and endless recursion in the
  second.
- **A rotation runs beside the form, never in place of it**
  (`_pages/auth/login/model/use-session-resume.ts`). That is the case the transport cannot
  cover: a cold arrival has been refused nothing yet, so there is no 401 to react to. It
  needs no guard against StrictMode any more — the single flight above is the guard. What
  it must not do is withhold the form until it answers: that would put the state of a
  client hook in front of the one form on this site that has to work with no JavaScript.
- **The shell runs the same rotation, once per visit**
  (`_app/layout/session-recovery.tsx`). A server-rendered header sees only the access
  token, so a visitor whose fifteen minutes lapsed reads as a stranger while their week-long
  refresh token is still good — and a public page makes no browser request for the transport
  to catch a 401 on. So the shell asks once itself, and only when the server reported
  nobody. The latch that stops it asking twice is module-level on purpose: it has to
  survive the `router.refresh()` it triggers, and it is released again by a render that
  does report somebody.
- **A form submits to a Server Action**, and the two that open a session (`login/api`,
  `register/api`) are the reason: cookies are written on the server, and the same contract
  schema refuses an obvious mistake before a request is spent. Whether the submit survives
  a page with no JavaScript is what tells the two apart — see "Forms" below. A login is the
  one form on a site that has to, and it is the one that keeps the plain `action={...}`.
- **Logout and signed-in password change go through the BFF in the browser.** Both
  identify the current refresh family from the cookie scoped to `/api/auth`. A Server
  Action posts to the URL of the page it sits on and receives only the access cookie.
  Password change uses the transport's session refresh lock so concurrent refreshes in
  the browser wait for the replacement cookies. Both flows refresh the rendered shell.
- **Deleting the account ends the session from a Server Action**
  (`_pages/profile/api/delete-account-action.ts`), unlike a logout: the API needs only the
  access token, which a page's action carries, and deletes every refresh token itself, so
  nothing scoped to `/api/auth` has to be handed over. `authApi.deleteAccount` mirrors the
  cleared pair into this origin's jar the way `login` mirrors an issued one. The erasure
  retires the account's listings, so the action reads them first (`GET /listings/mine`, a
  `USER`'s alone) and afterwards does what `deleteListingAction` does for each —
  `updateTag(listingTag(id))` — and `revalidateTag(CATALOGUE_TAG, "max")` once: a listing's
  read is cached with no lifetime, and nothing else would ever refresh it. An account with
  no listing on offer revalidates nothing — neither cache holds anything of it. The action then
  redirects to `ROUTES.accountDeleted` — the home page with `?account=deleted`, whose notice
  is the one thing left to tell a visitor with no session (`ACCOUNT_DELETED_PARAM`; anybody
  may type it, and all it does is repeat a sentence). The dialog sits at the end of
  `/profile`, under a paragraph saying what is erased and what stays; it asks for the
  password, a wrong one lands under its box (`PASSWORD_INCORRECT`, a `403` — not a `401`,
  which the transport would spend on a refresh), and a refusal for something still open
  lists every matter of `params.open` in the contract's words (`OPEN_MATTER_MESSAGES`) with a
  link to where it is put right (`openMatterLinks` in `model/open-matter-links.ts`): the
  payouts page for a host's share or fee, "Trips" for a refund owed (only ever the guest's),
  and for a stay or a dispute the tab of the stays page the refusal says holds it
  (`params.asGuest` → "Trips", `params.asHost` → "Hosting"), both when both do. A thread with a deleted account is drawn closed
  (`conversation.closed`): its messages stay, and a notice takes the reply box's place — the
  API refuses a message to it (`CONVERSATION_CLOSED`).
- **The login form's inputs stay controlled** even though the action reads the request
  rather than the state. React resets an uncontrolled form once an action settles, which
  would wipe what the visitor typed at the moment the message explaining it appears. The
  other forms have no such problem: `react-hook-form` owns their values, and an action that
  comes back with a refusal changes nothing about them.
- **The forms show what comes back under the same field names** —
  `shared/lib/form-errors/form-errors.ts` maps a zod issue and an `apiErrorSchema` issue onto one
  shape, because they are the same thing on two sides of the wire. `fieldMessages` is the
  last step of it: every box of every form ends in the same line, and writing the map out
  at each of them is one more place to hand a field its neighbour's messages.
- **A `?next=` is a path of this site or it is nothing** (`shared/lib/next-path/next-path.ts`):
  `//evil.com` and `/\evil.com` are absolute URLs to a browser, and following one would
  make the login page an open redirect. The action checks it again after the page has:
  an action is an endpoint of its own, and this one ends in a redirect.

## Roles

The role arrives in the session (`/auth/me`) and decides two things on this side: which
screens are offered, and which one a visitor is shown. Neither of them is the access
check — the role is a claim of a signed access token, only the API holds the secret that
verifies it, and `RolesGuard` refuses every request on its own merits regardless of what
this side decided.

- **`requireRole(role, next)` is what a section of one role calls**, not a `currentUser`
  followed by a comparison at the top of each page. It is `requireUser` plus one
  comparison, and the argument is the same "where to come back to" a server render is
  never told about itself.
- **Two roles, and hosting is not one of them.** `USER` and `ADMIN`: whoever owns a listing
  hosts it, so every user is offered the dashboard, Messages and both halves of the stays,
  and what the screen draws for a host is read off the rows — `viewer.id` against
  `listing.ownerId` on the listing page ("This is your listing" and an edit link instead of
  the booking form; the API refuses a booking of one's own listing), the side of the stays
  page on a card. The account panel calls a user a "Member", not a guest or a host.
- **A wrong role answers `notFound()`.** The dashboard is a user's own section; to an admin
  it is a URL with nothing behind it.
- **Membership of a set, not a hierarchy**, exactly as the guard reads it in `apps/api`:
  an admin does not reach a user's dashboard by being senior to one. `/listings/mine` is
  scoped to the caller, and an admin has no listings of their own to put on it.
- **The proxy cannot help.** It sees an httpOnly cookie it cannot open, so the gate in
  front of `/dashboard` is the same "is there an access token" it performs for `/profile`.
  A new protected route is still a line in `PROTECTED`.
- **The header offers, it does not permit** (`_app/layout/header.tsx`). The link is
  rendered for the role that has a use for it; the section behind it answers the same way
  whether or not the link was there. So does a button inside a page: the "Cancel" on a
  stay is drawn for its guest, the host of its listing and an admin (`mayCancel`), and
  nobody else, who could not even read the stay — the API refuses them either way, and
  what is being decided here is what to put on the screen.
- **A page can have one scope per side rather than one page per role**, and `/bookings` is
  that case: `GET /bookings` narrows what it returns by the caller — a user sees the stays
  they took or the stays taken against their listings, an admin all of them — so the page
  has no scope to get wrong. Which half a user sees is `?side=HOST`, drawn as the "Trips"
  and "Hosting" tabs (`side-tabs.tsx`): a value of the URL like the ordering, carried by
  every link of the slice and by a hidden box of the dialog, never a chip, and kept by
  "Clear all"; switching tabs drops the filters, since a listing or a guest of one half
  names nothing on the other. The side decides what to call the list, whether the guest
  box is offered, which half of a review a card offers, and the `side` of the listing
  box's lookup. A `?guestId=` in place of the scope would be a rule to re-check on every
  request.
- **The waitlist is a screen of its own, `/waitlist`, with the sides of `/bookings`** (`_pages/waitlist`).
  A user sees the ranges they wait for — answered whole, capped at `MAX_WAITLIST_ENTRIES`, with
  "Leave" on each — and, under `?side=HOST`, the ranges waited for on their listings; an admin,
  who waits for nothing, sees every range with no tabs. The second list is a keyset page
  (`GET /waitlist/demand`) and the first is not, which is why each side is its own component
  of the page. A host is shown the dates and not who waits — the API answers `waiter: null`
  for them, and a booking is what introduces a guest — while an admin's card links the
  waiter's account. A page rather than a section of "Trips" because three roles read it and
  the paged side does not fit inside another paged list; a slice rather than a group, because
  `/waitlist` shares no route segment with anything. Joining starts on the listing: the
  booking form compares its dates with the calendar's taken ranges (`callsForWaitlist`) and
  submits to `joinWaitlistAction` instead of a hold when they overlap. Both actions read the
  calendar again and answer `stale` — the hold's on `DATES_UNAVAILABLE`, the waitlist's on
  `NIGHTS_AVAILABLE` (`model/booking-refusal.ts`), each by its code rather than the `409`
  they share — so a stale one flips the form the right way rather than repeating the
  refusal. The calendar is a window, so
  the form also remembers the range a hold was last refused for — nights past the
  window could otherwise never reach the waitlist. Only free nights are a `409` from the
  waitlist (`NIGHTS_AVAILABLE`); a full list is a `403` (`WAITLIST_FULL`), which leaves the
  shared availability cache alone.
- **The admin's section is `/admin`**, three screens: every listing on offer, each one
  edited and retired through the same `save-listing` and `delete-listing` features the
  owner runs; `/admin/users`, the accounts, each leading to `/admin/users/[id]` — where
  a user's account is blocked, and its stays and listings are one link away
  (`/bookings?guestId=`, `/admin?ownerId=`) rather than listed again; and
  `/admin/payments`, what the money paths set aside (`_pages/admin/payments`). That one is
  four lists of the API behind tabs — the provider's events the worker gave up on, the
  refunds a guest's bank sent back, the stays whose owed refund or host payout stopped
  retrying — each its own route with its own cursor, so `?list=` picks a list rather than
  filtering one, and an unknown value lands on the default the way an unknown `?side=`
  does. Inside a tab the list is filtered like the stays — a dialog, chips, one search at
  one address — by what its query in `@repo/contracts` takes: an event by its id and a part
  of its type, a bounced refund by its refund and payment ids, a refund or a stuck stay by
  the stay and its listing, guest and host (filled in by name), and every tab by the days
  it was set aside, either end alone. Switching tabs drops the filters; switching the half
  of the bounced refunds keeps them, since a refund a notice named may be resolved since.
  An event and a stuck stay are retried with no confirmation, since every job behind
  them is idempotent; a bounced refund is resolved with a note in a dialog, because the
  same card refuses it again and the money goes back outside Stripe. The four admin
  notices about something set aside lead to their tabs filtered down to their own row
  (`describeNotification`: the event's id, the refund's id, the stuck stay's id), and the
  stay of a row is one link further; `PAYOUT_SHORTFALL` — a payout recorded for less than it
  reserved, nothing set aside — leads to the stay itself. A row dealt with between the
  notice and the click leaves that filter empty, and the page says so rather than "nothing
  matches" (`NoLongerWaitingNotice`), pointing to where the row is now: the other half of
  the bounced refunds, or the stay. The tab names and the one builder of the screen's
  address live in `shared/config/routes.ts` (`SET_ASIDE_LISTS`, `SET_ASIDE_FILTERS_OF`,
  `setAsideHref` — the list, its filters and the cursor) rather than in the page, because
  the notification entity links to them and may not import a page; the page writes every link through the same function, so a
  notice cannot lead to an address the page redirects away from. The two listing write
  actions, `save-listing`'s and `delete-listing`'s, send their author back to the section
  of their own role (`listingsSectionFor` in `shared/config/routes.ts`), read off the
  session rather than bound by the page — an action is an endpoint, and a destination it
  was handed would be one more value to distrust. An admin's account page — the viewer's own
  included — carries no controls and no activity: the API refuses to block an admin, a
  control that could only reach that `403` is not worth drawing, and an admin neither books
  nor lists. A deleted account's page draws a "Deleted" badge and when, and no access card —
  there is nothing left to block, and the API answers a block of it `404`; the users list
  filters such accounts under the status "Deleted", which "Active" and "Blocked" leave out.
- **One link is current in the navigation**, the deepest one containing the path —
  `/admin` contains `/admin/users` as surely as the users link does.
- **Ownership of a row is the API's answer, not the page's guess**
  (`_pages/dashboard/listing-edit/api/own-listing.ts`). Both edit screens read
  `GET /listings/:id/edit` rather than the public listing: it adds the private check-in
  address, and the owner gets `404` for a retired listing or somebody else's row,
  so the owner's section never draws a form the `PATCH` would refuse. It is `no-store` on
  both sides, the one read of a listing that is never cached or tagged. The rule that
  matters still lives in `ListingService`, which compares the owner on every write.

- An admin can reach address correction from a booking, including one whose listing is
  retired. The retired listing's form submits only the private address and the listing version.

## Forms

Two kinds, and what tells them apart is whether the submit has to survive a page whose
JavaScript never arrived.

- **The login form is the one that has to** (`_pages/auth/login`). It stays a plain
  `<form action={submit}>` over `useActionState`: the browser posts `FormData` to the
  action with or without React, its boxes are controlled by hand so an action that comes
  back with a refusal does not empty them, and nothing validates it in the browser at all.
  A visitor who cannot sign in cannot use the site, so that form spends a round trip on a
  mistake rather than a dependency on hydration.
- **Every other form validates in the browser first** — registration, the listing form both
  dashboard screens run, the booking form. They are `react-hook-form` over the same
  contract schema the action parses, tied together by `useActionForm`
  (`shared/lib/action-form/use-action-form.ts`), and they submit through `onSubmit` rather than
  `action`, so the values travel as an object rather than as `FormData`. That is the trade,
  taken deliberately: a password policy stated a round trip after the fact is stated in the
  wrong place, and none of these screens is reachable by somebody who could not run the
  script that rendered it.
- **Registration asks for the password twice, and only while it is hidden**
  (`_pages/auth/register/ui/register-form.tsx`). The second box is a question about what was
  typed behind asterisks, so the eye on the first one answers it: revealing the characters
  takes the box away and `unregister` takes its value with it, or a mismatch nobody can
  see any more would go on refusing the submit. It has no eye of its own — that would show
  a copy of what the box above is still hiding. The rule is `registerFormSchema` in
  `@repo/contracts`, beside the request schema rather than in the component: the
  confirmation never travels — the form hands `registerAction` the two fields the contract
  describes — but the sentence a visitor reads is worded where every other one is, and the
  field is optional there because its absence is exactly how the schema reads "the
  password is on the screen".
- **What a page with no scripts falls back to is `method="post"`, and it is not
  cosmetic.** A `<form>` with neither a `method` nor an `action` submits a `GET` to its own
  URL, so an unhydrated registration form would put the typed-in password into the address
  bar, the browser history and this server's access log. The attribute makes that failure a
  `405` from a page route that takes no `POST`, which is the right shape for it: nothing
  happens, and nothing leaks. With the script running, `handleSubmit` calls
  `preventDefault` before anything else and the attribute never comes up.

What `useActionForm` ties together, and what each third of it owns:

- **The schema is the contract's, and it runs twice.** `registerSchema`,
  `createListingSchema` and `createBookingSchema` refuse a field where it was typed and
  refuse the payload again inside the action — an action is an endpoint of its own,
  reachable by anything that can spell its id, so the browser's parse is a convenience and
  never the check. Nothing is validated in a component: a rule that is not in the contract
  does not exist.
- **A form on a page most visitors only read defers its schema** (`deferSchema`,
  `shared/lib/action-form/defer-schema.ts`): it is downloaded when the focus first enters
  the form (`onFocus={schema.preload}` on the `<form>`), and a box left is judged once it is
  here. A press never waits for it. Sent before the schema has loaded, or when it could not
  be, the form goes to the action unchecked, and the action's refusals land under the same
  boxes in the same words. Only a schema that converts nothing can be deferred, and its
  import goes in a module of its own, so the chunk holds those schemas.
- **A box is judged when it is left, and re-judged on every keystroke after that**
  (`mode: "onBlur"`, `reValidateMode: "onChange"`). Refusing a password at its first
  character is a message that stays wrong for as long as it takes to type a right one;
  leaving the message up after the mistake is gone is the other half of the same error.
- **What the server refuses is put back under the fields it names.** `FormErrors` is the
  same shape it always was, and the hook writes each message into field state with
  `setError` — so an API refusal and a schema refusal reach the screen through one line of
  markup. The server keys a message by the issue's dotted path (`address.latitude`,
  `pricing.dates.0.date`), the name `react-hook-form` gives the same box; one deeper than
  the boxes go — a rule about a whole row — sits under the nearest group the form holds. A
  name whose group the form does not have is dropped rather than stored under a field nothing
  renders, and `defaultValues` is what says which names those are — it names the boxes, not
  everything the schema needs. What the schema needs and no box holds is `bound` instead
  (the listing a booking is taken against): it goes into the form's values so the browser
  parses against the whole contract schema rather than a narrower copy, and stays out of
  the list of names, because a refusal about a field with nothing on the screen would
  otherwise take the focus that belongs to the one the visitor can fix.
- **The first refusal takes the focus, and only the first.** Client-side that is
  `react-hook-form`'s own `shouldFocusError`; server-side it is `shouldFocus` on the first
  field the answer names. A form long enough to scroll otherwise reports a failure the
  visitor cannot see.
- **A form-level message is not a field's.** `FormErrors.message` — an unreachable API, a
  `409` about nights somebody else took — is rendered by the form itself in a `FieldError`,
  which is a `role="alert"` and therefore announced without being tied to a box.
- **A call that never came back is a message too, and nothing else is.** When the
  browser's request to the action fails — the connection dropped, this server restarting —
  Next passes on the `fetch` rejection, a `TypeError`, and the hook answers it as a
  form-level message instead of handing the page to the error boundary over a blip. What
  the action throws on the server is still thrown: a drift from the contract belongs to
  the boundary, and a `redirect()` reaches the client as a rejection the router handles.
  The message does not claim that nothing happened — the request may have landed before
  the connection went — and a retry of a write that did is refused by the API in its own
  words.

**Every box is a `FormField`** (`shared/ui/form-field.tsx`), and it exists for the wiring
rather than for the markup:

- **`aria-invalid` and the message are linked by `aria-describedby`.** One says a box is
  wrong, and without the link a screen reader sees an error it cannot identify. Each box
  gets a React ID so fields with the same name in different forms keep their own labels,
  descriptions and errors. `FieldError` renders only when there is an error to describe.
- **A description is a hint beside the label, never a paragraph under the box.** Every
  box and every group of boxes that explains itself does it through
  `shared/ui/hint-label.tsx`: `HintLabel` for a box — `FormField`, `FilterField` and
  `LookupField` draw it from their `description`, and a box no `register` can reach draws
  it itself with the id `hintOf` derives (`PolicyField`, a `Select` under a controller) —
  and `HintFieldSet` for a group with a `<legend>`, as the two price groups of the listing
  form are. A `FieldDescription` under
  a box or a legend is not written by hand, and neither is the aria of a group: the text is
  rendered twice, once in the popover and once visually hidden under the id `hintOf`
  derives, and that id goes into the control's `aria-describedby` — or the fieldset's,
  which `HintFieldSet` also points at the legend's text in `aria-labelledby`, because the
  icon inside the legend would otherwise join the group's name. Every id is derived from
  the one the component is handed, so no reference can name an element that is not there.
  What stays a `FieldDescription` is a note about the whole form rather than one of its
  boxes — the hold under the booking form, the resume under the login form.
- **A bound on the length is a count, never a `maxLength`** (`limit`, drawn by
  `shared/ui/character-count.tsx`). A hundred characters of a title is not a number anybody
  counts on sight, so the box says how much of its allowance is gone; what it does not do
  is take the rest away. `maxLength` is the one HTML constraint `noValidate` does not
  switch off, so it would stand in front of the contract exactly where every rule of a form
  here is the contract's to state — and it says nothing while it does it: a pasted
  paragraph loses its end in silence, where `A description may not be longer than 2000
characters` reaches the box either way. The number is read off the schema
  (`createListingSchema.shape.title.maxLength`) rather than written down again, and it is
  counted the way the schema counts it — trimmed — or it would promise room the parse then
  refuses. It subscribes by name in a component of its own, because whoever holds a
  subscription re-renders on every keystroke and that has to be one line rather than the
  whole form. Both spellings of it live there: `12 / 100` beside the box and a sentence for
  a screen reader, joined to the box through `aria-describedby` and announced when it takes
  focus rather than as it changes.
- **The value is rendered by the server.** `register` leaves a box uncontrolled and reaches
  the DOM through a ref, which runs after hydration — so the component passes
  `defaultValue` as well, or the edit screen would go out with four empty boxes and fill
  them in a moment later. It is the initial value and nothing after it, and it is read off
  the form once rather than on every render: from the first keystroke the value belongs to
  `react-hook-form`, and a default that moved along with it is what Base UI's
  `FieldControl` reports as a box turning controlled. The DOM would ignore the new default
  anyway — its own dirty-value flag goes up the moment the visitor types — so the only
  thing writing it again produced was the warning.
- **The control is a child function, not a prop.** The boxes differ — a password reveals
  itself, a description is several lines, a price steps in cents — and what surrounds them
  does not. Spreading what the function is handed is the whole of the wiring at a call
  site.
- **Text becomes what the contract wants at the box, not in the action.** `register`'s
  `setValueAs` is where a price and a capacity stop being strings, and an empty box becomes
  `undefined` rather than `0`: the schema then says the field is missing, which is what
  happened, instead of refusing a number nobody typed.
- **Every rule a person can break is worded by the contract, not by the screen.** A form
  validating in the browser makes zod's own wording the first thing a visitor reads, and
  `Too small: expected string to have >=3 characters` names the type system rather than the
  thing being asked for. So each of those rules carries an `error` where it is written —
  zod 4's spelling, which replaced the deprecated `message` — and the two codes a plain
  string cannot reach take a callback beside them instead: `numberMessage` in `listing.ts` and
  `dayMessage` in `booking.ts`, which is what tells a box left empty from text nothing could
  read. A form does not restate any of it, and the API answers with the same words.
- **A rule about a pair of fields waits until it has the pair.** `createBookingSchema`
  guards both of its refinements on the dates parsing at all, as `listingQuerySchema` does:
  without that, an empty check-in box is refused for being in the past —
  `"" >= earliestToday()` is false — and the visitor is told something untrue about a box
  they have not filled in, beside the refusal that is actually about it. Turning off
  `criteriaMode` would only hide it, since the API returns both issues and
  `toFieldErrors` collects them either way.
- **`noValidate` stays on every form**, for the reason the filter dialog gives: the
  browser's own validation would preempt the contract with messages of its own, in its own
  words and its own place.

**A form with no fields is neither of the two** — the confirmations behind a destructive
action (`delete-listing-button.tsx`, `block-button.tsx`) submit a bound id and
nothing else, so they stay a plain `action={submit}` with nothing to validate. A form that gains a box somebody types into stops being this case —
the dialog that cancels a stay was one and is not any more: it carries a reason, required
of the host and optional for the guest and an admin, so it is `useActionForm` over
`cancelFormSchema` (`features/cancel-booking/ui/cancel-stay-dialog.tsx`), the contract's
body. So is the dialog that deletes an account, over `deleteAccountSchema`: the password
is its box. Neither are the `GET` forms of the filter dialogs, which navigate rather than
mutate; those are the next section.

## Search, filters and the URL

The catalogue's filters live in the address bar. The server reads `searchParams` for the
first batch, and filter controls navigate by submitting a form or following a link.

**"Show more stays"** uses the API's next cursor through the BFF and appends the batch
to the list and the map. The map uses the initial batch to fit its camera, so adding
markers leaves the camera in place. The catalogue keeps the extra results and scroll
position in its browser history entry when the visitor opens a listing. Back restores
that entry with the area and filters in its URL. Until the chunk that parses the saved
pages has loaded they are held (`lib/catalogue-snapshot.ts`): leaving meanwhile saves them
again rather than the first page alone, "Show more stays" puts them back instead of asking
for a page, and a visitor who has scrolled by then stays where they are, or goes on from the
first restored card when the button they stood on goes away. Changing the search starts a new list.
Existing URLs that carry a cursor still open at that position.

Bookings, waitlist demand, the inbox and admin lists use the API's `previousCursor`
and `nextCursor` for their page links. The search stays in the URL. A cursor whose page
comes back as the first one (no `previousCursor`) redirects to the list's own address
(`leaveCursorOfFirstPage`), since the screens tell the first page by its missing cursor.
The pager stores
the scroll position with the browser's history entry when a visitor opens a detail.
Reviews and notifications append batches in place. Threads prepend older messages
and keep the same visible message in place as the list grows. The extra rows on these
screens stay in the current document's memory, scoped to the visitor for private reads.

**The stays screen is the same shape over a different list** (`_pages/bookings/overview`), and what
the two share sits in `shared`. In `shared/ui`: the box of a search form (`FilterField`),
the `GET` form of the dialog (`FilterForm`), the chips that take a filter off
(`FilterChips`), the ordering box (`SortSelect`), the pager (`Pager`) and
the three notices a list shows in place of itself — a cursor the API will not read
(`StalePageNotice`), a search the contract refuses (`RefusedSearchNotice`) and an answer
the filters emptied (`NoMatchesNotice`). The two admin lists are the same shape again:
`_pages/admin/users` over accounts, and `_pages/admin/overview` over the catalogue's own
filters plus `ownerId` — the one the catalogue's contract takes and only an admin has a
use for, shown as a chip named by the owner's name and address. In `shared/lib`
and `shared/api`, the domain-free mechanics the two slices' search modules would otherwise
each spell: `filtersHref` and `singleParam` and `searchParamsHref` (`search-params.ts`),
`dayLabelOrAny` (`dates/dates.ts`), `messagesExcept` (`form-errors.ts`), `pageOrNullOnStaleCursor`
(`api/keyset-page.ts`).

What is _not_ shared is anything that knows what is being filtered — the field set, the
labels, the schema wiring, `readXxxSearch`, `sortOptions`, `activeFilters` — and that
stays in the slice of each screen, which is why `catalogue-search.ts` and
`bookings-search.ts` are two files rather than one generic one. The line is the same one
`FilterForm` draws with `href` as a prop: the slice hands over what it knows (the route,
the field order, the labels) and the shared half does the assembling. A generic
`createKeysetSearch(config)` was weighed and left out — it trades ~50 lines a reviewer
checks by reading them once for a parameterised type that is harder to read than either
copy.

The exception is two screens over the _same_ contract. The catalogue and the admin's
listings both put `listingQuerySchema`, so its half of the job — the boxes
(`ListingFilterFields`), the chips (`listingFilterChips`), the orderings and their labels
(`listingSortOptions`) — lives once in `features/listing-search`, and each slice hands it its own
link builder. What stays in the slices is what differs: the route, `readXxxSearch`, and
`ownerId`, the admin's extra filter. That also means a spec of either search module
imports a component through the feature's public API, which is why `vitest.config.ts`
compiles JSX although nothing is rendered.

The `shared/ui` components are there rather than in `@repo/ui` because none of them is a
primitive: one speaks this application's `FieldErrors` and ends in its `fieldMessages`,
another navigates with `useRouter`. What they compose — `Field`, `Input`, `Badge`,
`Select`, `Empty` — is what lives in the design system.

The rules below are written about the catalogue and hold for both, with two differences
worth naming: the stays are personal, so that read is `no-store` and carries no tag; and
`listingId` is also reached by a link on a card, which fills the box in through the URL.

**An id filter is filled in by name** (`shared/ui/lookup-field/`) — `ownerId` on the
admin's listings, `listingId` and `guestId` on the stays, and those two with `hostId` on
the admin's payments (`/lookups/hosts`, not `owners`: a stay outlives its listing). Nobody remembers a uuid, so the
box is a combobox over `/lookups/*`: three characters of a name or a title are a
search, a whole uuid is the one row it names, and what is picked travels in a hidden input
as the id it always was — the URL, the contract, the chips and the canonical address do not
know the box changed.

- **The suggestions are the API's to scope**: each lookup answers with the rows its filter
  can match for this session, so a suggestion is never a filter that empties the list.
- **One request per pause, never one per letter**: the box waits 300 ms, and a keystroke
  aborts whatever the previous one was waiting for (`signal` on `apiRequest`, joined with
  the transport's timeout by hand — `AbortSignal.any` is newer than the browsers Next
  targets). An abort, before the headers or while the body streams, arrives as
  `ApiUnreachableError`.
- **The list pages as it scrolls**: twenty at a time, the next page asked for with the
  cursor the API handed back when the list nears its end — three letters can be half the
  site's accounts. One page at a time: a ref guards the request, because two scroll events
  can arrive before the render that shows it. The requests live in `use-lookup-search.ts`
  beside the box, and which answer may still land on the list in `lookup-search.ts`, pure
  and covered by a spec.
- **A row the URL names only by id is named by the page, on the server** (`valueOption`):
  `lookupsApi.optionOf` asks the same lookup by the whole id once per render, beside the
  list, and the chip reads the same name. Not the box — the dialog mounts it anew each time
  it opens, and each opening would ask again. Where nothing answers, the box shows the id.
- **Typed text that was not picked is submitted as it was typed**, a pasted id included: the
  contract then answers it under the box, rather than the filter staying what it was. The
  box keeps that text when its popup closes, which Base UI would otherwise reset to the
  name of what was picked. A value the contract refused stays as it was typed, like in
  every other box.
- **It is a browser call by nature** — it runs on keystrokes in a box already on the
  screen — and the dialog it lives in already needs JavaScript, so it costs nothing that
  compact toolbar had not already spent.

- **Every filter is a modal** (`shared/ui/filters-dialog.tsx`, which each list's
  `*-filters-dialog.tsx` fills with its own boxes, route and link builder), and the
  toolbar above the list is two controls: the button that opens it, with a count of what
  is applied, and the ordering. The screen is the chips and the stays, not a panel of
  boxes.
- **The form inside it is a `GET` form** (`shared/ui/filter-form.tsx`, inside
  `FiltersDialog`). Submitting it writes the filters into the URL and the browser goes
  there, so the dialog needs no action and nothing to keep in step with the boxes: the
  values come back out of the address the server rendered from.
- **Where there is JavaScript, that form navigates to the canonical address itself.** A
  `GET` form submits every box it has, so the address it lands on is the long one below
  and the page replaces it a round trip later — which the address bar shows, and a
  commercial screen should not. So `onSubmit` builds the link out of the submitted fields
  with the very function the chips and the ordering write theirs with
  (`catalogueHref` / `bookingsHref`) and pushes it. The fields are read as they were
  submitted rather than merged into the search on the screen, and trimmed the way
  `singleParam` trims what it reads back: either would be a value that canonicalises to
  something else, and the redirect would run after all.
- **The redirect underneath it stays load-bearing** — it is what canonicalises a submit
  with no JavaScript behind it, and a URL somebody typed or shortened by hand. The client
  path is the fast one over it, not a replacement, which is why the form keeps its
  `method` and its `action`: without a script it is exactly the form it was.
- **What the dialog holds is open state and nothing else.** A document navigation used to
  close it by taking the page away, and a soft one leaves it standing — so the submit and
  the "Clear all" beside it close it themselves. The boxes are uncontrolled, so a popup
  left open would go on showing filters the address no longer carries.
- **It carries `noValidate` like every other form here**, and this one has the sharper
  reason. The boxes state `min` and `step` so the keypad offers the right thing, and the
  browser would otherwise refuse a submit over them in its own words and its own place,
  before `listingQuerySchema` has said anything. A search arrives out of a URL, so a value
  the contract refuses reaches this dialog already filled in — and a submit the browser
  blocks would leave a visitor with a box they cannot correct by pressing the only button
  in front of them.
- **One search, one address** (`canonical` in `lib/catalogue-search.ts` and in
  `lib/bookings-search.ts`, the `redirect` at the top of each of the two pages). A `GET`
  form submits every box it has, so the dialog
  lands on `?from=&to=&minPrice=100&…` — the same search a chip writes as `?minPrice=100`,
  and `listingQuerySchema` reads the blanks as the absences they are, so both are answered
  identically. Two addresses for one answer is what the redirect exists to stop: a link
  longer than the search it carries, a second entry in the router cache for a page already
  there, and a pair of URLs a crawler reads as duplicates. The page redirects before it
  asks the API, so the cost is a redirect rather than a fetch, and a search the contract
  refuses is canonicalised too — the boxes showing the mistake belong at the address it
  will be corrected at. The stays screen buys less by it — that read is `no-store`, so
  there is no cache entry to split and no crawler to confuse — and does it anyway, because
  a screen of this shape answering the same question at two addresses is the drift the
  rule exists to stop.
- **The canonical address is the filters and nothing else**, which is what makes it
  comparable: it is the link `catalogueHref` would have written, so the parameters are in
  its order, a repeated one is gone with the value it stood for, and a parameter this
  catalogue does not take is dropped. A campaign tag on a link into the catalogue does not
  survive that, and would have to be carried deliberately if one ever appears. The redirect
  is temporary rather than permanent for the same reason: which addresses collapse into
  which is a decision of this slice, and a 308 would be cached by the browser for good.
- **What that costs is a search without JavaScript.** A dialog and a `<select>` both need
  it, so a visitor whose scripts never arrive can read the catalogue and take a filter off
  a search somebody sent them — a chip is still a link — but cannot ask a question of their
  own. That is the trade the compact toolbar is, and it is the one thing to weigh before
  moving another control behind a door.
- **The boxes are one field component** (`filter-field.tsx`), and it derives the `id` from
  the field name rather than taking it as a prop: the boxes are portalled into the dialog,
  and a label pointing at a bare `from` would follow whatever else on the page carries
  that id.
- **A chip is a link that removes one filter** (`active-filters.tsx`, `activeFilters` in
  `lib/catalogue-search.ts`). Removing a filter is another address, so it needs neither
  JavaScript nor an action, it survives a reload, and Back undoes it.
- **The map's area is a filter with no box** (`bounds`, catalogue only). The map writes its
  view widened outwards to a grid of 64 px at its zoom (`areaOfView` in `lib/map-camera.ts`):
  every area is a page cached apart and fetched from the frontend's address inside the
  catalogue's shared limit (`CATALOGUE_READS`), so a pan smaller than a cell writes nothing
  and visitors near one place share an answer. The address rounds it to five decimals
  (`mapBoundsParam` of `@repo/contracts`) so one box has one address. The map rounds its
  edges outward to keep listings at the edge of the view in the search.
  If rounding closes the gap in an antimeridian box, the address covers all longitudes.
  A "Map area" chip takes it off and nothing else does: "Clear all" keeps it like the
  ordering, since it is where the visitor is looking rather than what they asked for, and
  the dialog carries it in a hidden field so a change of filters keeps the area. Not being
  a box, it is left out of the count on the dialog's button (`dialogFilters`), and with
  nothing else on, neither the chips nor the dialog offers "Clear all". A link carrying
  one answers without a map in view — a phone in list mode, a deployment with no key.
- **The dates are one chip, not two.** `listingQuerySchema` refuses half a range, so a
  chip that took away only the check-in would write a link the catalogue cannot answer.
- **The ordering is a select over the same four links** (`catalogue-sort.tsx`,
  `sortOptions` in `lib/catalogue-search.ts`). Choosing one navigates to the address that
  option writes, so it is still a value of the URL: it can be sent to somebody else and
  Back undoes it. The set comes from `listingSortSchema.options`, so a fifth ordering
  added to the contract needs a field label and a direction. Both the trigger and the
  menu show the field label and direction icon, with the direction also available to
  assistive technology. Each
  option drops the cursor, and has to: the API issues one under the ordering it was asked
  for and refuses it under another.
- **The default ordering leaves no trace in the URL.** `newest` is what the contract picks
  for a catalogue nobody has asked anything of, so the link to it is the bare `/listings`
  rather than `?sort=newest`. An ordering the contract refused marks no option as chosen —
  the parse has already refused the search, and the message under the box says so.
- **Sorting is not a filter**, and two places say so: it gets no chip — there is no
  unordered catalogue to fall back to — and "Clear all" keeps it (`clearedFiltersHref`).
  What it does travel in is every link this slice writes and the dialog's form, as a hidden
  box beside the prices: a form submits every field it has, so without one showing the
  stays would put them back in the order they were published.
- **A filter the contract refused is still shown as it was typed.** It came out of a URL
  like every other one; the parse has already refused the search, and the chip is what
  lets a visitor take the refusal off again.
- **A value a box cannot show is still reported.** Every box lives inside the dialog now,
  so every message about one is repeated in the toolbar — a refusal behind a closed door
  is a page that looks broken for no stated reason.
- **An empty screen says which of the three emptied it**, and only the first of them is
  the same sentence on both lists. A search nothing matched is a filter away from an
  answer, so it is `NoMatchesNotice` and it points at the chips — the way out is already
  on the screen. A list with nothing in it at all is not: an empty catalogue and a guest
  with no stays are each a message about that list, written in its own slice, and the one
  that can offer a first step does (`ROUTES.catalogue`). The third is the search the
  contract refused, which reached no API at all — `RefusedSearchNotice`, next to the
  messages under the boxes. Telling a visitor to widen a filter when there was none is
  what the split exists to stop.
- **Which of the two the list is showing is one read** — `activeFilters(values)` in the
  page, handed to the toolbar as a prop. The toolbar counts it on the button and draws it
  as chips while the empty state asks whether it is empty, and two calls would be two
  chances to answer the same question differently.

## Metadata and structured data

What a crawler reads a page by is two things, and both are built from what the page
already renders — a document that disagrees with the page it sits on is what a crawler
penalises, and that drift is what a shared schema exists to prevent.

- **Every absolute URL is built on `siteOrigin()`** (`shared/config/site.ts`): the root
  layout's `metadataBase`, so a page writes its canonical and `og:url` as paths, and every
  `url` and `@id` of the JSON-LD (`siteUrl(path)`). It is the address people are sent to,
  not the host that answered, so a preview names its pages by production's: `SITE_ORIGIN`,
  else `VERCEL_PROJECT_PRODUCTION_URL`, which Vercel sets on every deployment, else this
  machine's port. A fallback rather than a failure, unlike `API_ORIGIN`: a bare host is
  read as `https`, and a value that is not an address is passed over like an empty one —
  the root layout's `metadataBase` is built on it on every request, and a `new URL` that
  threw there would take every page down.
- **The site is named once** (`SITE_NAME`, `SITE_DESCRIPTION` and `SITE_LOGO` in
  `shared/config/site.ts`): the title template, the shared link, the JSON-LD's
  `Organization` and `WebSite`, the manifest and the shell's own wordmark all read it.
- **The pictures are file conventions of `app/`**: `favicon.ico`, `icon.svg`,
  `apple-icon.png`, and `opengraph-image.png` and `twitter-image.png` with their `.alt.txt`
  beside them. Next puts them on every page beneath and ranks them above any page's
  `openGraph` — which is why a listing's cover reaches a shared link through the same
  convention and not through `openGraph.images`: `app/listings/[id]/opengraph-image.ts` and
  `twitter-image.ts` over `api/listing-image.ts` outrank the brand card by being deeper, and
  a listing without photos answers with the brand card itself.
  The manifest (`app/manifest.ts` over `_app/seo`) and the `Organization`'s `logo` name the
  PNGs of `public/` instead — an `app/icon` file is served under a hashed address a
  document cannot state. The logo in the shell is `BrandMark` (`_app/layout/brand-mark.tsx`),
  the same drawing in the theme's tokens; the files are that drawing in fixed colours, and
  a change to one is a change to all of them.
- **The title is the page's, set into the layout's template** (`%s · StayDesk`). A page's
  `openGraph` replaces the layout's whole rather than merging into it, so a page that sets
  one names `siteName` and `type` again; a page that sets none is shared under the site's
  own title and description.
- **What to index is decided by the page that knows its address.** The catalogue's
  `generateMetadata` (`lib/catalogue-metadata.ts`) indexes the bare `/listings` and
  nothing else: an ordering is the same rows reordered, a price or a guest count is
  unbounded and each value near-identical to its neighbour, and a pair of dates stops
  being a search the contract takes the day it passes — indexed, each would be a
  duplicate under one title competing with the catalogue. Every search, cursor page and
  refused search is `noindex, follow` with no canonical: `noindex` beside a canonical
  pointing elsewhere are two answers to one question, which Google advises against. An
  address the page redirects away from is never rendered and needs no rule. The listing's
  (`api/listing-metadata.ts`) states the title, the description cut to a result's length
  (`lib/description-summary.ts`, counted in the characters a reader sees and cut at the
  last word that fits whole) and the shared link off the row — through `findStay`,
  the page's own answer, shared within the render, so the two never disagree on whether
  there is such a listing; a missing
  listing is `noindex`, since the page draws it under a 200 (see "Waiting, and failing"). The home page and `/readme` name themselves as the
  canonical in a static `metadata`, so a query on either is not another page. The sign-in
  and sign-up forms are `noindex, follow` in a static `metadata`: a form is not content, and
  every `?next=` is another address of it.
  None of these is a `Disallow` in `robots.txt`, which would stop a crawler from reading
  the `noindex` at all.
- **A crawler finds the listings through the sitemap** (`_app/seo`, wired by
  `app/sitemap.ts` and `app/robots.ts`), because the catalogue's pages past the first are
  `noindex` and a search engine stops following the links of a page left out for long.
  `sitemap.xml` names the home page, the catalogue, `/readme` and every listing with its
  `updatedAt`, read page by page through the unfiltered catalogue at `MAX_PAGE_LIMIT`
  under `CATALOGUE_TAG` with an hour's lifetime — a hold changes what is free, never which
  listings exist, but a reseed replaces them and names no tag — and fails with the API
  rather than answering an empty list.
  `robots.txt` keeps a crawler out of the BFF and of the proxy's `PROTECTED` sections,
  each a redirect to the login page for a stranger, and names the sitemap. Both render
  per request through `await connection()`: the API is not there while the site builds,
  and the origin is read at runtime. Not `dynamic = "force-dynamic"` — it turns a `fetch`
  that sets no `cache` into a `no-store`, `revalidate: false` included (the check reads it
  as falsy), and such a read would skip the Data Cache every time.
- **JSON-LD goes on the page whose data it describes**, never into a graph assembled in
  one place for screens it cannot see: `Organization` and `WebSite` in the shell, the
  `ItemList` of the rows the catalogue drew under its search's address, the cursor left
  off as the shared link leaves it (none on an empty page), the listing's
  `VacationRental` — the `Accommodation` it lets with its `occupancy`, an `Offer` at the
  default nightly price as a `UnitPriceSpecification`, a `PostalAddress` of its city and
  country, an `AggregateRating` off the review
  summary once somebody has rated it, rounded through the summary's own `toFixed(1)` — and a `BreadcrumbList` on both. `availability` is
  left out: the calendar answers it per night, and a document cannot promise dates for a
  listing as a whole. Each builder takes the parsed contract type the page renders, never
  fields assembled by hand or a read of its own.
- **What it earns is a crawler's reading, not a rich result.** Google's vacation-rental
  result is a partner programme, and outside it the listing's markup is incomplete by
  Google's rules — it wants a street address and coordinates, which a stranger is not
  told — so Search Console reports it as such and an `Offer` nested in it draws no
  price in the results. The `AggregateRating` sits on a `LocalBusiness` subtype rated on
  its own site, which Google treats as self-serving and draws no stars for. Both are
  still valid schema.org that states the page's facts.
- **It is untrusted text inside a `<script>`.** An owner writes the title and the
  description, and an HTML parser closes a script at the first `</script` whatever its
  type, so `JsonLd` (`shared/ui/json-ld.tsx`) writes through `serializeJsonLd`
  (`shared/lib/json-ld/`), which turns every `<` into `\u003c` — the whole defence, with a
  spec beside it. A data block is never executed, so the CSP's nonce has nothing to say
  about it. `breadcrumbJsonLd` and the `JsonLdNode` type the builders return sit beside the
  serializer, so `shared/ui` exports the component and nothing else.
- **`shared/lib` stays under Steiger's grouping threshold** (`shared-lib-grouping`: more
  than fifteen entries, a number the rule hardcodes and no option raises). It counts
  files, a spec included, so a module with a spec lives in a folder of its own beside it
  (`money/`, `next-path/`, `form-errors/`, `json-ld/`, like `dates/`) and is one entry
  rather than two; the segment's `index.ts` names the file inside.

## The README on the site

`/readme` (`_pages/readme`) renders sections of the **root `README.md` and of `docs/`**, the
one text for GitHub and the site; nothing of it is copied into the application.

- **Which sections**, of which file and in what order is `README_SOURCES` in
  `shared/config/readme.ts`, by GitHub's anchor of the heading. The tiles link
  through `ROUTES.readmeSection`, typed by the same list and by `README_SUBSECTIONS`, the
  nested headings a tile is about, and `readme-sections.spec.ts`
  holds every anchor to a heading of the real file, and each to one appearance on the page —
  so renaming a heading there fails `pnpm test`, and is fixed in those lists.
- **The tiles are one list** (`entities/highlight`): `/readme` opens with all of them, the
  home page shows `FEATURED_HIGHLIGHTS`, the few it leads with. The home page says what the
  project is and how to try it; it does not repeat the catalogue's search or its list, only
  a row of the newest stays.
- **The files are bundled as text** by the `*.md` rule of `next.config.js` and are inputs of
  `build` and `test` in `turbo.json`: an edit reaches the site with the next deployment.
- **Links are resolved for the site** (`lib/readme-link.ts`) against the file they
  are written in: a section the page holds scrolls, whichever file the link names,
  everything else — another site, a file of the repository, a section the page leaves out —
  opens in a new tab. GitHub strips `target` from Markdown, so the README carries none.
- **Mermaid is drawn on the server** (`lib/diagram-svg.ts`) by `beautiful-mermaid`, which
  knows fewer shapes than GitHub (no `[/"…"/]`); the same spec draws the diagrams.
- **Images are not handled**: the sections have none. One added there needs its file served.

## Live updates

The API pushes over one stream per browser — `GET /events`, Server-Sent Events, read
through the BFF at `/api/events` — and everything live on this side listens to that one
stream.

- **One connection, many listeners, many tabs** (`shared/api/server-events.ts`). The first
  `useServerEvents` of a tab joins and the last one to unmount quits. Across tabs, the one
  holding a `navigator.locks` lock opens the `EventSource` and passes every event to the
  others over a `BroadcastChannel`; the others queue for the lock and the next one takes
  over when the leader quits or closes. A browser holds six connections per origin over
  HTTP/1.1 for all its tabs together, so a stream per tab would queue the whole site behind
  six tabs. A feature that wants live data adds a listener and a member to
  `serverEventSchema`, never a second stream — the messages between users did exactly that.
- **Every listener starts with a `sync`.** The connection's own, or one built from the
  latest count the tab knows of for a listener that arrives later — or, for a joining tab
  whose first news from the leader is an ordinary event that overtook the `welcome`, from
  that event's counts — so a first `sync` means "the state now" and a later one "there
  was a gap" (`useRefreshOnEvents`, behind `LiveRefresh` on the feed and the threads and
  `LiveThread` on an open thread, redraws on the second kind). A burst of events while a
  render is in flight asks for one more render after it rather than one per event.
- **The browser reconnects by itself after a drop, and gives up on a non-`200`** without
  saying which. The API closes every stream after five minutes so the reconnect passes its
  guard again, and by then the access token may have lapsed. A stream the browser gave up on
  is answered with one ordinary request — `GET /notifications/unread-count`, which refreshes
  the session through the transport if it gets a `401` and does nothing else otherwise —
  and a reconnect that waits twice as long with every failure in a row, up to five minutes,
  until a connection opens. Refreshing blindly would rotate the session every two seconds
  against a route that answers `404` or `500`. Each delay is drawn from the upper half of
  its range, so browsers refused together by a restarting API do not return together, and
  the window's `online` event drops the delay and reconnects at once.
- **Counts are absolute, not deltas, and ordered by revision.** Every event carries both
  unread counts — `unreadNotifications` and `unreadConversations` — and every connection
  opens with a `sync`, so the bell and the badge beside Messages take the number they are
  given and never count for themselves. The bell's count also arrives in the answers to this
  tab's own reads, and two roads do not keep each other's order: each count carries its
  `unreadRevision` — one sequence for both counts — and each of them keeps the highest. That
  rule is written once, in `useLatestCount`, and so is the badge's ceiling (`badgeCount`).
  Below `xl` the badge is behind the closed sheet, so the menu button carries a dot of its
  own and says the count in its name.
- **The BFF streams this one answer.** Everything else is buffered and cut off after nine
  seconds; a `text/event-stream` is handed on as it arrives, the deadline covers its
  headers only, and the browser leaving is what aborts the upstream request.
- **The bell is the shell's** (`_app/layout/notification-bell.tsx`) and renders for a
  session only. So it is loaded only for one: the header reaches it and its toasts through
  `account-notifications.tsx`, a Client Component calling `next/dynamic` — called from the
  server header itself, `dynamic()` kept their chunks in every visitor's first load. Its count comes from the stream rather than the server render — one number
  should have one source — and its list is read when the popup opens
  (`use-latest-notifications.ts`, which owns the popup's `open` for that reason); a re-read
  that fails while it is open keeps the rows already shown, and the next opening asks
  again. A new notice is
  announced with a toast by its neighbour, `notification-toasts.tsx`, rather than by the
  bell: the announcement does not depend on the popup, and a second listener on the
  stream costs a subscription, not a connection (`toast` is re-exported by
  `@repo/ui/components/sonner`, beside the `Toaster` that draws it).
- **The wording is `entities/notification`**: the bell, the toast and `/notifications` all
  draw a notice, and `describeNotification` is an exhaustive switch over the contract's
  types, so a new kind stops compiling there. Steiger cannot see the shell as its second
  consumer — the `features/logout` case — and its `insignificant-slice` is off for it.
- **A message is not a notification.** It reaches the stream as `message.created` (to both
  sides of the thread) and `conversation.read` (to the reader's other tabs), never as a row
  on the bell. The list of threads redraws on either, an open thread on a message of its
  own it has not drawn yet — the one this tab just sent is already there. The reply box is
  not keyed by anything the page drew: it empties itself through `useActionForm`'s
  `onSuccess` when the action answers `NO_FORM_ERRORS`, so no re-render — a live reply, a
  message from another tab, a turn to an earlier page — can wipe a draft.
- **An open thread is marked read only once its end is on the screen, and only while its
  tab is visible** (`mark-read.tsx`). The page opens at its top, so the newest message of a
  long page sits below the fold: an empty mark after the list waits for an
  `IntersectionObserver`. The thread re-renders on every message, in a background tab too,
  and a mark from there would put the badge out for a message nobody saw; a hidden tab
  waits for `visibilitychange`.
- **Marking one read is a browser call**, made on the click of the link, because the click
  is a navigation and must not wait for an action; marking all read on the feed page is a
  Server Action plus `refresh()`. Either way the API publishes the new count, and every tab
  of the account hears it.

## The installed app

The site is a Progressive Web App: the manifest (`_app/seo/manifest.ts`), a service worker,
and the "This device" section of `/profile`.

- **The worker is `public/sw.js`, plain JavaScript and never bundled** — a worker is fetched
  by its URL. It caches one thing, `public/offline.html`, shown in place of a page load the
  network failed; every other page is personal or live, so a copy served from the worker
  would be somebody's stale screen. The offline page is self-contained — inline styles, the
  logo inline — because nothing but that document is there offline, and a change to it
  bumps the version in `OFFLINE_CACHE`, or installed copies keep the old one. Activation
  removes only older caches of the same prefix.
- **A page load does not wait for the worker to boot.** Activation turns on navigation
  preload, so the request leaves while the worker starts and the worker answers with
  `preloadResponse`; without it every navigation of an installed site would pay the boot
  first.
- **The worker is served with a policy of its own** (`next.config.js`: no cache, its own
  CSP), and `proxy.ts` leaves `/sw.js` out of its matcher so one policy applies, not two.
  `ServiceWorker` in the shell registers it on every page with `updateViaCache: "none"`, so
  a deploy reaches every installed copy on its next visit.
- **The install offer is caught on whichever page a visit starts** — `beforeinstallprompt`
  fires once, early — by the same shell component, kept in `shared/lib/pwa` and read by the
  profile's button through `useSyncExternalStore`. The browser's own offer is left alone. An
  iPhone fires nothing, so the section says how to add the site from the Share sheet, and
  `appleWebApp` in the root metadata is what Safari reads in place of the manifest.
- **Whether this browser is pushed to is the device's; how is the account's.** The "This
  device" section (`ui/device-settings.tsx`, its operations in `model/device-push.ts`)
  subscribes and unsubscribes this browser; the "Push notifications" dialog beside the email
  settings (`ui/push-settings.tsx`) edits the account's muted groups, quiet hours and hourly
  limit on every browser at once. The server reads `GET /push/config` behind a Suspense
  boundary: a key draws both, `null` draws neither, and an API that could not answer draws
  a retry while a subscription already here can still be turned off. The dialog reads the
  saved values when it opens and patches only what changed, checking only what it sends:
  the stored zone arrives unchecked (`storedPushPreferencesSchema`), since a browser with
  older zone data may not know it, and must not stop the dialog loading or saving anything
  else. A changed quiet window takes the zone of the browser that edits it, any other save
  keeps the stored zone, and a saved limit outside the offered ones is offered beside them. Every request names the account
  the page was rendered for (`?accountId=`), and the API refuses it for another session's
  (`PUSH_ACCOUNT_CHANGED`), so a stale tab reads and writes nobody else's settings.
- **The browser remembers what it subscribed, and for whom.** `localStorage` keeps the
  confirmed endpoint and its account for the pages; Cache Storage keeps the subscription
  with its secret for the worker, which has no session and proves itself to
  `POST /push/subscriptions/maintenance` with the secret instead. On
  `pushsubscriptionchange` the worker registers the successor with its predecessor's
  secret, all tabs closed included, and subscribes again itself when a browser expired the
  old one without a successor. A renewal is kept until the API confirms it, so a lost reply
  is retried with the same pair. A renewal the API refuses for good
  (`PUSH_SUBSCRIPTION_REUSE`) drops the worker's copy and tells open pages, since only a
  page with the session can register the browser again. The signed-in shell reconciles on
  mount, on focus at most once a minute, on reconnect and on the worker's message; the
  profile's section re-reads the device on the same triggers and the same minute
  (`DEVICE_PUSH_FOCUS_INTERVAL_MS`).
- **A push shows its text only to the account it was sent to.** Before every push the
  worker asks the BFF who this browser belongs to (`/api/push/device-owner`, below) and
  compares the delivery's `subscriptionFingerprint` — the SHA-256 of the subscription's
  secret, which the API's gateway puts inside the encrypted payload — with its own
  subscription. Either failing, an answer that does not come within five seconds
  included, shows a generic silent "Open StayDesk" in its place: browsers require a visible
  notification for every push, and a cached owner would show one account's message to the
  next one after a sign-out the worker had not heard of. That is the trade: a slow BFF costs
  the text of a push, never its privacy. **Only another account retires the
  subscription; no owner at all only hides the text.** The hint goes with the access cookie
  whenever the API clears it, a refresh refused after a block or a reused token included,
  and such a session ended without anybody signing out here: retiring on it would switch
  push off for good on a device whose owner simply signs in again. So the subscription
  stays, renewals go on with its secret, the pushes arrive generic until the same account
  is back, and another account signing in retires it then. What has to stop on a revoked
  session the API stops itself — changing the password or email and resetting the password delete the account's
  subscriptions, a blocked account is pushed nothing, an erasure deletes them. An older message of a thread keeps the newer
  notification in its slot without a second alert, and a click opens the same-origin
  destination in a new window rather than taking an existing tab away from its work.
- **Every push carries a receipt, and the worker posts it back** — `received` when the push
  arrives, and `clicked` from the notification (`POST /api/push/receipts`,
  `credentials: "omit"`: the API takes it without a session, by the delivery's id). A
  receipt that fails is lost; the notification is shown either way.
- **One lock orders everything that touches the subscription.** Web Locks span the pages
  and the worker, so subscribing, unsubscribing, signing in and out and showing a push run
  one at a time across all of them (`withDevicePushLock` and its twin in the worker). The
  worker intercepts the sign-in posts (`ACCOUNT_CHANGE_PATHS`): the page gets its answer as
  soon as it arrives, while the lock stays held until the device is checked against the
  new account, so a push landing in between waits instead of showing the previous
  account's text.
- **Cleanup follows a confirmed sign-out, an erasure or another account.** A sign-out
  clears the device once the API has confirmed it. An erasure ends in the action's
  redirect, so the home page's notice clears it (`RetireDevicePush`) — only on the
  short-lived cookie the action sets (`ACCOUNT_DELETED_COOKIE`), never on the address
  alone, which anybody may send to a visitor whose access token has merely lapsed. Clearing
  closes the notifications on the screen, marks the opt-out in Cache Storage, unsubscribes
  and has the worker retire the subscription at the API with its secret; what fails is
  queued and retried on reconnect and focus, and the profile offers it as a button.
- **The browser suite blocks the worker** except in `offline.spec.ts` (see "Browser
  suite"), and its stack mints a VAPID pair per run (`vapidKeys` in `e2e/stack.ts`).

## Mutations and revalidation

Where a mutation goes:

| What it is                                              | Where                         |
| ------------------------------------------------------- | ----------------------------- |
| Opens a session                                         | Server Action                 |
| Changes something the server renders                    | Server Action                 |
| Needs a credential scoped away from the page (a logout) | the client, over `shared/api` |
| Lives in a client screen that polls                     | the client, over `shared/api` |

A Server Action is the default, and it is what the `api/` segment of a page slice holds.
The client path is for what a round trip cannot express — a poll for a webhook that has
not landed yet — and it goes through `shared/api` like every other call. A write on such a
screen is still an action, and what it answers is followed by an invalidation of the
query, so the cache hears of it.

**The stay's own page (`_pages/bookings/booking`) is that client path, and the only one.**
It is what brought TanStack Query in, and the query cache is the page's own
(`ui/booking-query-provider.tsx`) rather than the app's, so no other screen loads the
library. The reasons are two:

- **A payment is confirmed by Stripe's webhook, not by the browser that paid.**
  `confirmPayment` succeeding in the browser — or the bank sending the visitor back with
  `redirect_status` — only starts `refetchInterval` on the booking, which stops once the
  status moves. Declaring the stay paid off the browser's word would be trusting a URL
  anybody can type. The poll is bounded by the hold itself: unpaid, it lapses and `EXPIRED`
  is a change of status too. It also runs while a cancellation's refund is owed, until the
  job sends it, and after an admin's partial refund from this tab — the dialog's, or a press
  finished from the list under the stay — until `charge.refunded` moves the refund total:
  the ceiling the "Refund part" dialog states is measured against it, and would otherwise
  stay above what is left until a reload. That wait alone ends after a minute
  (`REFUND_REPORT_WAIT_MS`), since a finished press may name a refund whose webhook the tab
  has already read, and the API measures the next refund against Stripe's total anyway. Either wait slows down past its first minute (`pollDelay`) — a webhook or a
  refund that late is stuck, and a tab left open must not ask every two seconds forever.
  The form asks Stripe for the intent's status before it draws the boxes: the API answers
  the same secret while the hold is pending, so a reload between a payment confirmed in
  place and its webhook would otherwise offer "Pay" for an intent already paid. Such an
  intent starts the poll instead. What Stripe appends on the way back from a bank —
  `redirect_status` and the intent's id and secret — is read once and taken out of the URL
  (`history.replaceState`) whatever the status says, so a reload does not repeat a bank's
  old answer and the secret stays out of the history.
- **A hold whose payment is on its way is not offered "Cancel" on this page — a courtesy of
  the tab, not a rule about the booking.** `paid` is state of the tab (`bankAnswer`, or
  `onPaid`), and neither the server nor the list knows it: until the webhook lands the row
  is a plain `PENDING_PAYMENT`. So the list, a second tab and a reload that lost the state
  offer the button anyway, and `mayCancel` cannot carry the condition. Pressing it is safe
  — the API cancels the hold, tries to withdraw the intent and, when it has already
  succeeded, refunds it in full from its webhook and tells the guest (the "unheld" path,
  covered by `refunds a payment that lands on a cancelled hold` in
  `apps/api/e2e/specs/payment.e2e-spec.ts`). What the hidden button spares is a `Cancelled`
  badge followed by a `Payment refunded` notice, nothing that is owed.
- **`processing` counts as paid, and only because every method offered is instant.** A
  `redirect_status` or an intent in `processing` takes the form away until the webhook
  (`bankAnswerOf`, `PAID`). The API opens the intent with `INSTANT_PAYMENT_METHODS` alone,
  for which `processing` is a moment before `succeeded`; a method that settles over days
  could still fail after it and leave the guest with no form for the rest of the hold. So a
  method like that added on the API's side is a change to this page first.
- **Cancelling there goes through the same cache, and is not optimistic.** A cancellation
  decides a refund, so the page says `Cancelled` only once the API has: the dialog stays
  open while the request is on its way and with the reason in it on a refusal, as the
  list's does, and a success reads the booking again. The request itself is
  `cancelStayAction`, handed to `CancelStayDialog` like the list's action is; the page's
  `onCancelled` invalidates the stay's query once the dialog has closed: a browser call
  can invalidate nothing in the Data Cache, and an action that only invalidated would be
  an endpoint for emptying the catalogue's cache in a loop. So the action cancels, and
  frees the nights — its listing's availability, the catalogue, the router — only after a
  cancellation it made itself, for the listing the API's answer names. A refusal is
  returned rather than thrown, since what an action throws reaches the browser with its
  message hidden. What the two screens share — to whom "Cancel" is offered and in which
  role (`cancellerOf` from `@repo/contracts`, the API's rule: the guest, the host of the
  listing and an admin), the refund
  it is worded with or the fee it costs the host (`hostCancellationFee`, the rule the API
  charges by), and the dialog itself (`CancelStayDialog`: the warning, the reason box, a
  host's hold worded as declining it, and a form inside the popup, so every opening starts
  clean) — is `features/cancel-booking`; how the request is sent stays with each page, and
  so does whatever only the page knows (the tab's `paid`, above). Whether a hold still
  keeps its nights, and whether it waits on the viewer to pay, is `entities/booking`
  (`isHoldOpen`, `awaitsPaymentFrom`): the list's "Pay", the page's form and the offer to
  cancel all read the deadline there, so a hold past it is offered neither anywhere.

**A host's payouts are Stripe's embedded components** (`_pages/dashboard/payouts`): the
onboarding form until the account can receive transfers, then the payouts list and the
account's details (`ConnectAccountManagement` — a new bank account, the details onboarding
took), with the notification banner above both. Before either, a host with no account picks
the country it is opened in (`OpenAccountForm`, `openAccountAction` → `POST
/payouts/account`): Stripe fixes it at opening, pays out in that country's currency, and the
API refuses a session until then. The countries offered are the API's snapshot of Stripe's
list for the platform (`payoutsApi.countries`, read by the server render only in that state
— `readPayoutCountries`, which answers `null` rather than throwing, so an API that cannot
answer costs the form and not the page; an empty list gets its own card, since a select with
nothing in it cannot be filled — and streamed in a `Suspense` boundary, so the heading and
the fees do not wait for it). Their names are built by the server render (`countryOptions` in `shared/lib`,
`Intl.DisplayNames`) and handed to the form, so the browser's ICU never disagrees with the
markup. Opening the account is the one request that waits past the transport's ten seconds
(`timeoutMs` on `payoutsApi.open`): Stripe takes over four to open one. The action asks
again on a `409` another request's opening answers (`PAYOUT_ACCOUNT_BEING_OPENED`,
`model/account-refusal.ts`), once a second for long enough to outlast the eight seconds the
API gives Stripe, and puts a country Stripe refused since the render under the box,
re-reading the list.
The Connect instance is made in an effect — it injects a
script and reads `window` — and fetches its own client secret through the BFF
(`payoutsApi.session`) whenever its session runs out, so the secret is never part of a
server render. The status the page opens on is read on the server, off the row; while
onboarding is unfinished the panel asks the API to check with Stripe
(`payoutsApi.refresh`) when it opens and when the form is left, and re-renders the page once
the answer is that the account is enabled. Above the panel, `HostFees`
(`entities/host-fee`) lists what the host owes for cancelling paid stays and what was kept
back of their payouts towards it (`hostFeesApi.mine`); the admin's page of an account draws
the same section for that host (`hostFeesApi.ofHost`), with a "Waive" dialog on every fee
still owed (`_pages/admin/user/ui/waive-fee-button.tsx`). A host with nothing in it gets no
card. Both screens stream it in a `Suspense` boundary, since it is a second read the rest of
the screen does not depend on, and hand it the read rather than its result. Unlike
`PayoutsNotice` it does not degrade to nothing: no card already means "nothing owed", so an
API that cannot answer is said in a line instead, and anything else is thrown.
The dashboard shows a "Set up payouts" notice above the listings until the account is
enabled — bookings are taken either way.

**The site sends a `Content-Security-Policy`** (`src/_app/proxy/content-security-policy.ts`,
set by the proxy on every page): everything from this origin, plus Stripe's hosts for
scripts, frames, API calls and images, and a script nonce minted per request instead of
`'unsafe-inline'`. Next.js puts the nonce on its own scripts by reading the policy off the
request; the root layout reads `x-nonce` and hands it to `next-themes` and to
`ToolbarHeightScript`, the two inline scripts of this site's own (below). Every page renders per request already — the shell reads the
session — so the nonce costs no static page. A new third-party origin is a line in the
policy, and a new inline script needs the nonce, or the browser refuses it.

**The maps are Google's, and optional** (`shared/config/google-maps.ts`). `GOOGLE_MAPS_API_KEY`
is read on the server and handed down as a prop, like the Stripe key; empty, nothing of
Google's is loaded — the listing page names its place, the stay page shows its address and
"Open in maps". The listing page's area (`_pages/listings/listing/ui/listing-area.tsx`)
mounts `@vis.gl/react-google-maps` through `next/dynamic` only once the section nears the
screen, and draws a circle around the listing's public `location`, never a marker. It shows
a text fallback if the circle would cross the edge of Google's raster tiles or the Maps API
fails to load. The stay page draws the exact point with a Maps Embed iframe beside the address
(`check-in-address.tsx`). The listing form (`features/save-listing/ui/address-fields.tsx`)
loads `mapped-address-fields.tsx` with `lazy` only when there is a key, so a deployment
without one never downloads the library; that file wraps the address in an `APIProvider`: a
Places (New) completion box fills the boxes, city and country included unless the listing is
booked, and a draggable pin under them writes the coordinates, which then have no boxes of
their own. With no key, a key Google refuses at load, or the host pressing "Type the
coordinates instead" — a place Places cannot find, a search that does not answer — the
coordinates are typed. The catalogue (`_pages/listings/overview`) puts the list beside a map
of the page's listings (`catalogue-layout.tsx`, `catalogue-map.tsx`): side by side from `lg`,
one at a time behind a "Map" button on a phone, the map mounted through `next/dynamic` only
once it is on the screen and kept mounted after. A marker carries the nightly price at the
listing's public `location` (an `AdvancedMarker` with a Map ID, a price button in a map
overlay without one). The map is handed only what it draws of each listing
(`toMapListing` in `lib/map-listing.ts`), not the whole `Listing` the server's list
already carries. Markers open a small card linking to the listing, closed for good once
its listing leaves the page. Hover and focus highlight the corresponding marker or row
through `catalogue-highlight.tsx`. A camera gesture writes `bounds` through
`catalogueHref` after 500 ms of stillness, using `router.replace` to keep each pan out of
the Back history. A gesture ends once the map is idle with no pointer down. Input that
leaves the camera unchanged expires, and a resize ends the gesture while keeping any
area already queued. A pending map write yields when Next.js starts a navigation, including
from the site menu or Back (`instrumentation-client.ts`), and a navigation the catalogue did
not start keeps the map from writing until it commits — a replace would discard it. The
page hands the map the area already parsed (`boundsOfParam` in `lib/catalogue-search.ts`),
so the map's chunk carries no schema. Switching to the list on a phone still applies the
latest area. Fits wait for a visible map and use the address's area, the shortest
longitude arc around the current page's listings, or the world for an empty page. A page so
wide that it only fits the shallowest zoom leaves out up to a tenth of its listings when
that brings the map a step closer (`framed` in `lib/map-camera.ts`): one stay in Lapland
would otherwise press a page of European cities on top of each other. The step is counted at
the measured map's size, up to the assumed one below: a phone's narrower map that would stay
at the shallowest zoom anyway leaves nothing out. A page that fits any deeper always shows
every result.
A map search that comes back preserves the camera and any newer gesture, and a search
changed beside an area the view already writes leaves the camera where it is — fitting the
widened area again would zoom out a step.
The camera the map opens at is the server's (`initialCamera` in `lib/map-camera.ts`): the
same target, fitted to about the smallest map a laptop draws (`ASSUMED_MAP_SIZE`) at a
whole zoom in Web Mercator, so a larger map shows more around it and never less. With
`GOOGLE_MAPS_SIGNING_SECRET` the page also signs a Maps Static API picture at that camera,
in JPEG — lighter than the default PNG
(`lib/static-map-url.ts`, server only — the secret never reaches a prop), and a wide
screen shows it first (`static-catalogue-map.tsx`): a `<picture>` whose only `<source>`
is for `lg`, so a phone asks for nothing, at `fetchpriority="high"`, one zoom out at
`scale=2` because the API draws at most 640 px a side, and shown at 1280 CSS pixels — the
live map's geography at the camera's zoom, its labels twice as large until the swap. A
retina screen (`min-resolution: 2dppx`) gets four tiles of 640 CSS pixels at the
camera's own zoom instead (`pointAtOffset` centres them), so it is drawn at its density;
any other screen, Lighthouse's desktop and mobile included, never asks for them. The rows
overlap by `STATIC_TILE_OVERLAP` and the lower one paints over the upper, because Google
prints its logo and notice into every picture's bottom-left corner. Google places labels
in the world rather than in the picture, so one across a seam is drawn whole. No
markers in its URL: the prices over it are the page's own buttons, placed from the centre
by `offsetFromCenter`, in the server's HTML, lit with the rows and pressable with none of
Google's script. The server culls them by the picture; the browser, once it has measured
the frame, drops those outside it, so no price is focusable where nobody can see it. A
price that would overlap an earlier one of the page (`lib/crowded-prices.ts`) goes under it
and out of the tab order, still pressable: too little of it shows to be a touch target, and
its row leads to the same listing. The live map loads when the pointer or the focus enters the map, or a
price is pressed (its card then opens on the live map); it is created under the picture
at the same camera, which the camera hook takes as already fitted (`showsCamera`) while the
measured map still holds the whole target at that zoom (`holdsCamera`): a lower window gives
up some of the room above and below it first, while a phone's map is narrower than the
assumed one and is fitted to its own size. It
replaces the picture on `tilesloaded`, handing on the focus a price held. A picture that
fails — before hydration too, read off the element — gives way to the live map at once,
as does a phone pressing "Map", and so does a live map that fails to load, so its notice is
seen rather than a picture whose prices open nothing. A window larger than the picture —
its map wider than 1280 CSS pixels or taller than the mosaic's 1248 — has none at all
(`STATIC_MAP_MEDIA` in `static-catalogue-map.tsx`, bounds worked out from the shell's
sizes beside it): it would stand in grey bands, and covering more would take more
requests or a picture drawn at half its density. Such a window loads the live map at
once. Without the secret the live map loads as the page
hydrates, as before. Every same-tab link of the screen, a listing's
included, goes through the transition a pending map write yields to. Every map here
is raster, whatever the Map ID's own type (`renderingType`), so the CSP below holds for
the markers too. Every `APIProvider` loads in `GOOGLE_MAPS_LANGUAGE`: Google loads its
script once per document and ignores a second provider asking for another language.
TypeScript 6 includes no `@types` package on its own, so `apps/web/tsconfig.json` names
`google.maps` in `types`.
The loader copies the nonce of the first `script[nonce]` onto Google's script, so the policy
lists `maps.googleapis.com` in `script-src` and nothing more: a raster map needs neither the
`'unsafe-eval'` nor the `blob:` Google's CSP guide lists, as checked in Chromium under the
policy, panning and zooming included. Google's other hosts are in `connect-src`, `img-src`,
`style-src`, `font-src` and `frame-src` (`www.google.com`, the Embed frame) — all of them
only with a key, and on every page: a soft navigation keeps the policy of the document it
started from, so a map allowed on its own route alone would be refused on a listing reached
from the catalogue. The browser suite's stack blanks the key (`e2e/stack.ts`).

The policy has no `'unsafe-eval'`, so zod's `new Function` probe (made when the first
object schema is built) would be refused and logged in Chrome's Issues panel — a Lighthouse
finding even though zod swallows the error. Next.js runs `instrumentation-client.ts` before
the application. It sets `jitless` on the shared object that Zod 4 reads when its core
loads, so the policy applies even on a direct visit to a form and pages without schemas
can skip loading Zod. Zod documents `z.config({ jitless: true })` instead, and the global
is not part of its API, but importing `config` would put Zod's core into every page's
first load (`import { z }` puts all of Zod there). `instrumentation-client.spec.ts`
fails if an upgrade stops reading the global.

The secret Elements pays with is asked for by the form, from the browser
(`bookingsApi.payment`, `POST /bookings/:id/payment`), never by a render: opening it is a
write at Stripe, and a render runs again on every refresh. The page hands the form only
`stripePublishableKey()` — a runtime variable of this server like `API_ORIGIN`, so
switching Stripe accounts is a restart. A new hold lands on this page:
`createBookingAction` redirects there.

How the result is made visible, by what kind of data it is:

| Data                                            | Read                | Invalidated by                |
| ----------------------------------------------- | ------------------- | ----------------------------- |
| Personal (`/auth/me`, a visitor's own bookings) | `cache: "no-store"` | `refresh()` from `next/cache` |
| Public and shared (the catalogue)               | `next: { tags }`    | `revalidateTag(tag, "max")`   |
| A row its author has just edited                | `next: { tags }`    | `updateTag(tag)`              |
| Anything, from a webhook (a Route Handler)      | —                   | `revalidateTag` only          |

- `refresh()` and `updateTag` are Server Actions only; a Route Handler that calls either
  throws, and `revalidateTag` is what it has instead.
- `revalidateTag(tag, "max")` — the single-argument form is deprecated in Next 16.
- `router.refresh()` is the client-side equivalent of the first row and nothing more: it
  re-renders, it does not touch the Data Cache. It is right where the change was made in
  the browser (the session resume) and wrong for anything cached.
- Personal data is never given a tag and never cached. The Data Cache is keyed by URL and
  shared between visitors — a tag would only make it easier to serve one person's
  bookings to the next one.
- A cached read has to name its tags at the call site, in the `ReadOptions` the read
  methods already take. Nothing checks that a tag exists; the linter cannot see it, so it
  is a matter of review.
- **A tag does not cache anything by itself, so `revalidate` is not optional.** A `fetch`
  has not been cached by default since Next 15: the decision is read off `cache` and
  `revalidate`, and a request naming neither becomes a `no-store` with its tags attached
  to nothing — `{ next: { tags } }` looks like caching and is not, and the mutation
  invalidating that tag then has nothing to invalidate. It fails by being fresh, which is
  why nothing reports it. `ReadOptions` requires the field for that reason, and a read
  whose only invalidation is its tag says `revalidate: false` — `listingReviewsTag(id)` is
  that case, while the two reads a lapsing hold changes and the listing's own, whose photos
  a worker makes ready, carry the minute below instead.
- **`revalidate: false` trusts that every write goes through a Server Action here.** A
  row changed around the frontend — `db:seed`, `psql`, a call straight to the API — names
  no tag, so the cached answer outlives it until the Data Cache is cleared (`rm -rf
apps/web/.next/cache`; on Vercel a new deployment does not clear it). After a re-seed that is the listings'
  reviews: the pages keep drawing the previous data until then. That is the trade of a read with no lifetime, made deliberately — nothing in the
  API writes these rows on its own, unlike the holds and the photos below.
- **The Data Cache outlives a deployment**, so it may hold an answer of an older contract:
  a field made required since is missing from it, and the parse fails on every request
  while the API answers well. The transport therefore asks once more past the cache when a
  cached answer does not parse (`readPastCache` in `http-client.ts`), and only an answer
  of the API's own that does not parse is a drift. The stale entry stays until its tag or
  its lifetime replaces it.
- **The names live in `shared/config/cache-tags.ts`**, for the same reason `ROUTES` does:
  a tag is a string a read and a mutation have to spell the same way, and a typo in either
  half is a page that never updates or one that updates for nothing.
- **A tag is named after what a write changes, not after what a read shows.** There are
  four — `CATALOGUE_TAG`, `listingTag(id)`, `availabilityTag(id)`, `listingReviewsTag(id)` —
  because editing a listing changes the row and the catalogue but not who has booked it, and taking a
  booking changes what is free without touching the row, and a review changes neither.
  Tagging the availability with the row's tag would make every edit refetch every
  calendar and every booking refetch every row.
- **A read whose answer changes on a timer needs a lifetime as well as a tag**, and the
  two reads a hold affects are the case. A `PENDING_PAYMENT` hold lapses fifteen minutes
  after it was taken and puts its nights back on offer; nothing on this side mutates when
  it does, because the API releases it from a queue. So the catalogue and the availability
  carry `next: { revalidate: HOLD_SWEEP_REVALIDATE, tags }` — a minute, which is the
  interval of the sweep behind that queue rather than a number picked for the feel of it.
- **A photo becomes ready off the request, too**, and there the lifetime is only the net
  (`PHOTOS_READY_REVALIDATE`). The host's open form hears `listing.photo` and calls
  `publishPhotosAction`, which invalidates the listing and the catalogue once per set of ready
  photos (`isNews` remembers the sets in `unstable_cache`): an action that invalidated
  whenever it was called would let any account empty the catalogue's cache in a loop, and the
  listing's cached row cannot say what the catalogue shows, since a listing nobody has
  opened has none. A host
  who closed the tab leaves nobody to call it, and the row's minute does it instead.
- **That minute is named in `shared/config/cache-lifetimes.ts`**, and for the same reason
  the tags next door are: it is `SWEEP_INTERVAL_MS` of `apps/api/src/booking/infrastructure/booking-expiry.queue.ts`
  read from this side, and nothing across the wire checks that the two still agree — a
  literal at each call site is one more place to miss when that interval changes. Only a
  lifetime the API's own clock decides goes in there. A number chosen by this side for one
  screen stays at that screen, and `revalidate: false` is not a lifetime at all — it is
  how a read says its tag is the whole of its invalidation, and a name would only hide
  that.
- **Both halves of a write, in that order**: `updateTag` for the tag the author is about
  to read, `revalidateTag(tag, "max")` for the tags everybody else reads. The first makes
  the next request wait for a fresh answer, which is what stops an author's own save
  reading as lost; the second serves the previous answer while a new one is fetched
  behind it, which is what the rest of the site should get. `refresh()` after them is a
  third thing again — it throws away the router cache in the browser that made the
  request, and is what a `no-store` read needs, since none of it is in the Data Cache.

### Confirming a destructive action

A mutation nobody can undo — deleting a row, revoking access, anything the API answers
with a `DELETE` — asks first, in an `AlertDialog` from `@repo/ui`
(`features/delete-listing/ui/delete-listing-button.tsx`,
`features/delete-review/ui/delete-review-button.tsx`,
`features/cancel-booking/ui/cancel-stay-dialog.tsx`,
`_pages/admin/user/ui/block-button.tsx` and
`_pages/profile/ui/delete-account-dialog.tsx`, which asks for the password as well). Not a second button that takes the place of
the first: a modal takes the focus and refuses a click outside itself, which is what stops
the confirmation being hit by the hand that was already moving.

- **The form goes inside the popup**, not around it. The popup is portalled out of the
  subtree that renders it, so a submit button left behind in a form up here stops
  belonging to that form. `className="contents"` on the `<form>` keeps the grid of the
  dialog intact around it.
- **Its trigger never sits inside another form**, even though the popup leaves the DOM
  subtree. React bubbles a submit along the component tree, portals included, so the
  confirmation's own submit would reach the outer form's `onSubmit` as well. Where a
  delete shares a row with a form's buttons, the row goes outside the `<form>` and the
  submit reaches it through the `form` attribute (`extraAction` in
  `features/save-listing/ui/listing-form.tsx`).
- **The dialog stays open when the action comes back with a message.** A refusal the form
  could not prevent — a `404` for a row an admin retired first or for a hold that lapsed
  while the dialog was open, an unreachable API — belongs next to the button that
  provoked it, under the same `FormErrors` shape every other form shows.
- **A success does not have to redirect.** Deleting a listing does, because the screen it
  was on is now a 404; cancelling a stay does not, because the row belongs exactly where
  it is and only has a different status. What that one returns is `NO_FORM_ERRORS` and a
  `refresh()`, and the list re-renders behind the closing dialog.
- **What is reversible does not ask.** Signing out is a click away from being undone, and
  a dialog in front of it only adds one. The rule is the undo, not the danger of the word.

## Waiting, and failing

- **The catalogue and a listing have no `loading.tsx`.** Their reads are cached and public,
  so the page is nearly always ready, and a skeleton only hid it: React sends a boundary
  this large after its fallback even when it is complete, and once the fallback has been
  painted it holds the content back for up to 300 ms. Do not put one directly in
  `app/listings` either — it wraps `/listings/[id]` too.
- **A page with no boundary above it does not call `notFound()` for a missing row.** Next.js
  throws the rendered document away and sends an empty body, blank until the scripts have
  loaded. A listing's page draws `NotFoundNotice` itself (`orNull`, `isRecordId`), and its
  metadata and shared picture answer a missing row without throwing (`findStay`, `findListing`): a
  `notFound()` from either does the same to the document. The status is a 200, which is why
  the metadata says `noindex`. A failure of the API still throws, blank body and all: under a
  200 a crawler would index the error, and monitoring would not see it.
- **A listing's reviews wait behind a boundary of their own** (`ListingReviewsSection`), with
  the JSON-LD that states their rating: they are at the foot of the screen, and a slow read
  of theirs must not hold the document back. A list that restores its scroll and arrives
  after its page goes inside `LateList`, which mounts with the page: once the visitor has
  pressed, typed or scrolled, the window is left where they have it, and their position is
  saved even if they leave before the list has arrived.
- **A navigation is drawn by one bar for the whole site**, `NavigationBar` in the shell. It
  listens to the router's announcement (`ROUTER_TRANSITION_START`), so a link or a
  `router.push` needs nothing of its own. It is pending until the page arrives, or its
  skeleton where the route has one, and starts after 150 ms. With no skeleton the address
  is still the old page's until then, so a control that reads `window.location` asks
  `useNavigation` whether the visitor is already leaving, as `FindStayLink` does.
- **Every other route that reads the API has a `loading.tsx`**, and it is a one-line re-export like
  every other file in `app/`: the skeleton itself is a component of the page's own slice.
  What it draws is the shape of the screen it precedes, so nothing jumps when the answer
  arrives. Where several screens are made of one feature, the feature draws the wait of
  its own part and nothing around it — `ListingFormSkeleton` is the form, box for box —
  and each page puts it into the same frame it puts the form into (`new-listing-card.tsx`,
  `edit-listing-card.tsx`), so the title and the line are spelled once per screen. The card
  itself is the feature's (`ListingFormCard`): its width and spacing are spelled once for
  every screen, and the frame of each is a title and a line handed to it.
- **Words known before the answer are drawn over themselves.** A heading, a tab or a button
  waits as `PageHeadingSkeleton`, `TextSkeleton` or `ButtonSkeleton`: its own letters,
  hidden, so it wraps where the page does in any font. They are drawn out of order
  (`skeletonWords`): a `loading.tsx` is sent before the page has checked the role, and the
  words of an admin's screen must not reach a guest. The words are a constant
  in the slice's `lib` (`messages-heading.ts`), read by the page and by the skeleton. The
  toolbar's wait is `FilterToolbarSkeleton`. Where the top differs for an admin, both are
  written and `in-data-[viewer=ADMIN]:` picks one, by the role the shell puts on `<main>`; where it differs by the address, `SkeletonByParam`
  reads the parameter, and `FilterChipsSkeleton` draws the row of what is filtered by.
- **What the wait cannot know, it does not draw.** A part whose length depends on the
  answer ends the skeleton above it rather than guessing: the edit screens' wait stops at
  the legend of the date prices (`editing` on `ListingFormSkeleton`), because the rows a
  listing has — and everything under them — are not known until it arrives. A form that
  grows below a finished skeleton moves nothing already drawn; one that pushes a drawn
  button down is the jump the skeleton exists to prevent.
- **`not-found.tsx` is reached far more often than by a mistyped URL.** Every id that
  cannot name a row arrives there (`requireId`, `orNotFound`), and so does a user's section
  opened by an admin. Its screen is `NotFoundNotice`, which a missing or retired listing
  draws too.
- **Two error boundaries, because they catch different things.** `error.tsx` catches what
  a page throws; it cannot catch what the layout above it throws, and this shell reads the
  session before it renders anything — so an API that cannot be reached at all fails
  there. `global-error.tsx` is that case, and it replaces the document, which is why it
  brings its own `<html>`, `<body>` and token import. Next.js decides from the file itself
  whether a boundary is a Client Component, so both of those `app/` files carry the
  directive as well as re-exporting one.
- **Neither of them explains the failure.** What reaches a boundary is a drift from the
  contract or a 500, and both are for the console. The two failures a visitor can act on
  are already messages beside the form that provoked them.

## Styling and components

Tailwind CSS 4 with shadcn/ui on top of Base UI primitives. The components are **generated
into `@repo/ui`**, not installed as a dependency — they are ordinary source files of this
repository and are edited like any other code. `@repo/ui` is the design system; it plays
the part `shared/ui` plays in a single-package FSD project, and a primitive belongs there
rather than in `src/shared`.

`src/shared/ui` exists for what a second screen needs and the design system cannot hold: a
component that knows this application's `FieldErrors`, or one whose whole job is to
navigate with `useRouter`. The test is the dependency, not the size — anything that would
have to import from `#shared/*` or from `next/*` is not a primitive and does not go into
the package. Thirty-two are exported from there: `PageHeading` — the title and the line
under it at the top of a list screen —, `BackLink` — the ghost arrow link above a detail
screen's heading, back to the list it was opened from —, `ButtonLink` — a `<Link>`
wearing the button classes, the one spelling of "a link that looks like a button" (see
below) —, `ExternalLink` — an anchor to another site that opens in a new tab with
`noopener noreferrer` and saying so to a screen reader, spelled once, for the footer's
links and what leads off `/readme` —,
`FormField`, the one box every form that submits is made of, `HintLabel` (with
`hintOf`, the id of its hidden copy), the label and hint of a box `FormField` cannot wrap
because no `register` reaches it — the listing form's policy `Select` under a controller —,
`HintFieldSet`, a group of boxes labelled the way a single box is, `LiveRefresh`, which re-renders a
personal list when the event stream says it changed, and `FilterField`, `FilterSelect`,
`LookupField`, `FilterForm`, `FiltersDialog`, `FilterChips`, `SortSelect`, `Pager`,
`StalePageNotice`, `RefusedSearchNotice` and `NoMatchesNotice`, the parts every list
screen — the catalogue, the stays and the admin's listings and users — searches and pages
with. Beside them, not a component, `SearchNavigation`: the context through which a screen
hands `FilterForm` and `SortSelect` its own way of navigating — the catalogue's transition
that a pending map write yields to — instead of their `router.push`. `DateRange` and
`NightCount` draw a range of days and the nights it spans — on the stay's page and card,
the waitlist's card and the admin's stuck stays and bounced refunds.
`JsonLd` writes a page's structured data (see "Metadata and structured data").
`NotFoundNotice` is the screen of an address with nothing behind it. `LateList` goes around
the boundary of a list that arrives after its page (see "Waiting, and failing").
`CountryPicker` is the searchable country box of the listing form, the listing filters and
the payout form, over the names `countryOptions` (`shared/lib`) builds on the server.
`ToolbarHeightScript` is rendered once, by the root layout. `StickyToolbar` publishes its height as
`--sticky-toolbar-height` from an effect, so until the page hydrates that variable is 0, and
the catalogue's map, sized by it, would be drawn a toolbar taller and then shrink — moving
the static picture centred in it, a layout shift. The script, inline with the request's
nonce, measures the toolbar (`data-sticky-toolbar`) before its first frame is painted and
writes `--sticky-toolbar-first-height`, which `globals.css` gives the variable until the
toolbar writes its own. It runs at the start of the body, so it waits with a mutation
observer for a toolbar (found by its attribute) to be parsed, and for one still hidden
behind the skeleton to be revealed: React reveals that from inside a frame, and the
observer's microtask runs before the frame is painted. It measures again on every change
until the toolbar writes its own height, not once: a chunk of the stream may end in the
middle of the toolbar, and a height taken there was the catalogue's layout shift in two
PageSpeed runs of five. It takes the nonce as a prop and
awaits nothing: a component that read `headers()` itself held its page back from the first
flush of the stream, so the skeleton was painted first and a phone's largest paint came
seconds later in PageSpeed. One more is internal and
not exported: `CharacterCount`, the room left in a bounded `FormField`. A component only one screen uses stays in that screen's slice, exactly as
"pages first" says.

- The design tokens live in `packages/ui/src/styles/globals.css`;
  `src/_app/styles/globals.css` is a single `@import "@repo/ui/globals.css"`. Colours,
  radii and fonts are CSS variables, so write `bg-background` and `text-muted-foreground`
  rather than `bg-white` or a raw `zinc-800` — otherwise the dark theme breaks.
- Font tokens use native system stacks in `packages/ui/src/styles/globals.css`:
  `system-ui` for body text and headings, and `ui-monospace` for code.
  Keep fonts local to the operating system; no font loader or font downloads are needed.
- Tailwind sees only what the `@source` directives of that file name: `packages/ui/src`
  plus `app/` and `src/` of `apps/web`. The frontend is named rather than globbed as
  `apps/*` — that pattern also matches `apps/api/src`, and a class-looking string in a
  Nest service would emit CSS nobody asked for. A new top-level directory with markup, or
  a second frontend, needs a line there, or its classes are silently missing from the
  bundle.
- A new primitive comes from the CLI, run inside the package, and is never written by hand:

```sh
cd packages/ui && pnpm dlx shadcn@latest add dialog
```

The generator formats differently from this repository, so `pnpm lint:fix` from the root
belongs in the same step.

- Imports are `@repo/ui/components/<name>`. Inside the package the components reach each
  other through the `imports` map — `#components/button`, `#lib/utils`.
- Do not edit a generated primitive for the sake of one screen: pass `className`, `cn()`
  merges it with the base classes. What only one screen needs stays in the `ui/` segment of
  that page's slice; what a second screen needs moves down a layer, and what has no domain
  knowledge at all moves into `@repo/ui`.
- Base UI composes through the `render` prop, not through the `asChild` of Radix:
  `<PopoverTrigger render={<Button ... />} />`.
- **A link that looks like a button is a `<Link>` wearing the classes**, not a `Button`
  rendering a link. That spelling — `cn(buttonVariants({ variant, size }), className)`, so
  `tailwind-merge` resolves a screen's own class the way it does inside the primitive —
  lives once in `ButtonLink` (`shared/ui`), and a call site writes
  `<ButtonLink href={...} variant="ghost" size="sm">`: `variant` and `size` are the
  button's, everything else is `next/link`'s. `Button` keeps
  the `nativeButton` promise of Base UI — that what its `render` prop produces is a real
  `<button>` — and an `<a>` in there breaks it: the console says so in development, and
  what it costs is the form and accessibility semantics of the element.
  `nativeButton={false}` silences the message and is still the wrong shape here — it puts
  button behaviour on a link rather than leaving a link a link. So the rule is by intent:
  navigation is an anchor, an action is a `Button`. Every trigger that composes one
  (`DialogTrigger`, `AlertDialogTrigger`) is unaffected — a `Button` inside one is still a
  `<button>`.
- **A run of the same row is a list, and says so.** A `map` over data of any length —
  the catalogue's cards, the owner's dashboard, a visitor's stays — renders
  `<ul role="list">` with one `<li>` per row, and the layout classes stay where they
  were: a grid or a flex column behaves identically on the `<ul>`. What that buys is a
  count and an edge — a screen reader announces how many rows there are and where one
  ends, which a run of `div`s cannot say, and these rows are alike by design. What it does
  not buy is search ranking: nothing reads list markup for that, and what would read a
  catalogue is the JSON-LD beside it (see "Metadata and structured data"). `role="list"`
  is not redundant — Tailwind's preflight drops the marker from every `ul` and Safari drops the
  list semantics along with it, so the attribute is what puts them back.
- **What is not a collection is not marked as one.** A set written down in the code is a
  composition rather than a list: the toolbar's controls, the
  highlights, the weekday headings of the calendar. So is the row of chips under the
  toolbar — each one is a control that takes a filter off, and it belongs with the
  controls beside it rather than in a collection of its own. Their number is not something
  a visitor needs announced, and the markup would only be more to read past.
- The theme is `next-themes` with the class strategy (`src/_app/providers/providers.tsx`). A
  component that reads the theme renders on the server too — hence the `mounted` guard in
  `src/_app/layout/theme-toggle.tsx`.
- No CSS Modules and no other styling libraries. The only hand-written CSS is the token
  file in the package.

## Checks

The lint is two tools in one script, and both have to pass:

- **ESLint** carries the ordinary rules of the repository — TypeScript, React hooks, the
  Next.js plugin, Prettier. It holds **no** FSD rules. The React hooks preset includes the
  React Compiler rules: no ref read during render, no state set synchronously in an effect.
  They matter beyond style: the compiler itself runs on every build (`reactCompiler` in
  `next.config.js`, `babel-plugin-react-compiler`), and a component breaking them is one it
  skips, left re-rendering with everything above it. The `field` of `useController` carries
  a `ref`: once `field.ref` reaches a `ref` prop, the rule reports every `field.*` read
  during render. Every field destructures it
  (`field: { ref, value, onChange, onBlur }`), including the ones the rule does not flag.
- **Tailwind classes** are linted by `eslint-plugin-better-tailwindcss`, wired in by the
  shared presets (`packages/eslint-config/tailwind.js`) with `packages/ui/src/styles/globals.css`
  as its entry point — a token added there is a known class at once. It orders classes,
  rejects duplicates, conflicts, unknown classes and deprecated or non-canonical spellings,
  and `pnpm lint:fix` repairs the ordering and spelling. Generated shadcn files are subject to
  it too, so run `pnpm lint:fix` after `shadcn add`. A class that is a hook rather than a
  utility (Sonner's `toaster`, `dark`) goes into the `ignore` of `no-unknown-classes` there, not
  into an inline disable. Line wrapping of class lists is off on purpose.
- **Steiger** (`steiger.config.js`) owns the architecture entirely: the layer boundaries
  above, cross-imports between sibling slices, sidesteps of a public API, and the shape of
  the tree that no per-file linter can see (a slice without a public API, a segment in the
  wrong place, a slice with a single consumer).

The split is deliberate. A per-file rule can only match the text of an import, and that
text does not always name a layer — `../../home/ui/home-page` walks into a sibling slice
without spelling one. Steiger resolves the import to a file, so it catches that case and
names it correctly ("sidestep of public API") instead of reporting a generic restricted
path. Keeping half of the same rules in `eslint.config.js` bought only a second place for
them to drift, so they are not there. The trade is that an architectural mistake shows up
when the lint runs rather than while typing; `steiger ./src --watch` closes that gap
during work on the structure.

Four rules are switched off there, each with the reason next to it, and all four are the
same renaming showing through: `typo-in-layer-name` for `_app` and `_pages` (Steiger has
no setting for the renaming the Next.js guide prescribes, and reads the prefix as a
misspelling), `no-segmentless-slices` and `segments-by-purpose` inside `_app` (it reads
that prefixed layer as a sliced one, asks each segment to be divided again and takes
`providers` — one of the app layer's own concerns — for a by-essence name), and
`insignificant-slice` for
`features/logout` alone (the rule counts references between slices, and the shell's
account panel is a segment of a layer Steiger reads as sliceless — so the second consumer
of that slice is invisible to it). Everything else is on, `insignificant-slice` for every
other slice included — that one is what keeps "pages first" honest. Do not silence
anything else without writing down why.

`--max-warnings 0` means a warning equals an error. On top of that the shared config
enables `eslint-plugin-only-warn`, which downgrades every error to a warning — so the lint
fails on any remark at all. Fix it rather than disabling the rule. The same holds for
Steiger: an import it refuses is a sign the code sits on the wrong layer, not a reason to
silence the rule.

### Tests

**Vitest**, `*.spec.ts` next to the code, `environment: "node"` and no `jsdom`. Run it from
the root (`pnpm test`) — the task declares `dependsOn: ["^build"]`, and a spec that touches
`@repo/contracts` needs its `dist/`.

What has a spec here is narrow on purpose, and the rule is worth stating so the suite does
not drift into testing the framework: **logic a reviewer cannot re-check by reading it once**
— a parser whose input somebody else writes, a security gate, or an invariant that only
breaks under concurrency or a malformed answer. Four kinds, all in `src/shared` or `_app`
because that was where this logic lived until the catalogue arrived — the specs in
`_pages/` are the same four kinds, on a layer rather than in a layer. None of them is a
component:

- A parser of untrusted input — `shared/lib/next-path/next-path.ts` (where a visitor is sent after
  signing in), `shared/lib/json-ld/structured-data.ts` (an owner's text inside a script
  block), the `Set-Cookie` reader inside `shared/api/session-cookies.ts` (what
  becomes a cookie of this origin) and the two searches — `_pages/listings/overview/lib/catalogue-search.ts`
  and `_pages/bookings/overview/lib/bookings-search.ts`
  (`searchParams` onto the contract's query: what a blank box means, what a repeated
  parameter means, that the link the page writes parses back to the search it came from,
  that the address it redirects to is one it would leave alone — a canonical form that is
  not a fixed point is a redirect loop —,
  what each chip's link takes off — a chip that dropped the wrong half of a date range
  would write a link the catalogue answers with a refusal — and what the ordering's own
  links carry, since one that lost a filter or kept a cursor would answer a different
  question than the one on the screen).
- A security gate — `_app/proxy/proxy.ts`, which decides whether a request reaches a page
  or is bounced to `/login?next=…`, and the request id of `_app/bff/api-proxy.ts`: minted
  for every request, never taken from the browser, and the same on the API's request, the
  answer and the BFF's own line — the `502`, the `500` and a browser that left included.
- A concurrency or protocol invariant — the single-flight session refresh in
  `shared/api/session-refresh.ts` and the retry-one-401-once rule in
  `shared/api/http-client.ts` (whose spec mocks the refresh, so each spec covers its own
  module), and the event stream's protocol in `shared/api/server-events.ts` (one stream per browser and its handover between tabs, the
  growing delay before a refused stream is tried again, the `sync` every listener starts
  with), and `shared/ui/lookup-field/lookup-search.ts` (a next page of suggestions lands
  only on the search that still ends at its cursor — appended to a fresh first page of the
  same term it would repeat or skip rows): each has a real way to be wrong (a second rotation spent on an already-refreshed
  session, a retry loop) that only shows up under a race or a specific server answer, not
  by reading the function.
- A mapping with more than one rule to keep straight — `shared/lib/form-errors/form-errors.ts` (a zod
  issue, an `apiErrorSchema` issue and `react-hook-form`'s own field state reduced to one
  shape: which of `types` and `message` a box's messages come out of, and that a rule
  recorded as a bare `true` is not one of them), `shared/config/api-url.ts`
  (the trailing slash, the missing-env failure, the module-level cache), `shared/config/site.ts`
  (which of three sources names the site, the scheme Vercel's leaves off, a value that is
  not an address), the catalogue's indexing rule in
  `_pages/listings/overview/lib/catalogue-metadata.ts` (which addresses are indexed, which
  name a canonical — a wrong answer is a duplicate or a missing page in a search engine,
  seen weeks later), `_pages/listings/listing/lib/description-summary.ts` (an owner's
  text cut to a snippet: at a word, within the length, never through half a character),
  the JSON-LD builders `catalogue-json-ld.ts` and
  `_pages/listings/listing/lib/listing-json-ld.ts` (cents to the currency's units, the
  rating left out while there is none, the list left out on an empty page),
  `_pages/listings/overview/lib/map-camera.ts` (the map's view widened outwards to its
  zoom's grid, a box across the antimeridian and the one the widening closes, the shortest
  arc of longitudes around a page's listings — a box rounded inwards would drop a listing
  at the edge of the view from the list; the server's camera and the projection the static
  map's prices are placed by — a zoom a step too deep crops a listing off the picture, a
  price off by a few pixels points at the wrong street), `lib/static-map-url.ts` (Google's
  URL signature, checked against Google's own example) and
  `_pages/listings/listing/lib/months.ts` (the half-open range the calendar shades, the month
  rollover, the Monday-first offset — a stay's check-out day drawn as taken would be a
  free night the screen refuses to sell). What a stay costs is not here: the booking form
  quotes both rates by `quoteStay` from `@repo/contracts` (`nightlyPrice` per night, the
  non-refundable discount off the total), and its spec lives there, because the payment
  has to charge by the same rule.

A component is not tested: one that would break is one `check-types` and Steiger already
refuse. Nor is a Server Action's own body once it is only forwarding to `authApi` and
`mirrorSessionCookies` — both are already covered where they live, and re-asserting the
forward would test the mock rather than the code.

**New functionality gets a spec in the same change precisely when it fits one of the four
kinds above** — not by default, and not for a component or a Server Action's plumbing.
Judge it by the question above: would a reviewer actually catch a regression here by
reading the diff, or does it need a runner to provoke a race, a malformed answer, or an
edge of untrusted input? The second is what earns a `*.spec.ts`.

The session-cookies case is reached through `mirrorSessionCookies` rather than by exporting
the parser for the test. What has to hold is not "the header splits into parts" but "the
API's answer becomes these cookies and nothing else does", and the fixtures are therefore
the headers Express actually writes in `apps/api/src/auth/cookies.ts` — `Expires` next to
`Max-Age`, both spellings of forgetting a cookie, the `Domain` that must not be carried
over. The session refresh needs no `jsdom` either: `window`, `navigator.locks` and
`localStorage` are stubbed by hand (`vi.stubGlobal`) rather than rendered, because what is
under test is the retry and locking logic, not a browser.

### Browser suite

What belongs in the browser suite and how it is written is in `e2e/CLAUDE.md`, which loads
when a file under `apps/web/e2e` is read; read it before adding or changing a scenario.

## Port

The port comes from `WEB_PORT` (`next dev --port ${WEB_PORT:-3000}`). Do not write the port
into the code and do not change the script.

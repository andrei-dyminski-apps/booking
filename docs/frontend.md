# The frontend

The interface, its screens and how fast they are. The project itself is introduced in the [README](../README.md).

## Interface

`apps/web` is laid out by **Feature-Sliced Design**: routing stays in Next.js's `app/`, whose
files are one-line re-exports, and the code lives in `src/` as layers that import downwards
only (`_app → _pages → features → entities → shared`), each slice reached through its public
`index.ts`. New code starts in the page that uses it and moves down a layer only once a second
page does. [Steiger](https://github.com/feature-sliced/steiger) checks all of it inside
`pnpm lint` (see [Commands](development.md#commands)); the layout is described in
[apps/web/README.md](../apps/web/README.md).

The frontend is built on **Tailwind CSS 4** and **shadcn/ui** over Base UI primitives (preset `base-nova`, icons from `lucide-react`). Forms are **react-hook-form** with the contract schema as its resolver, submitting to a Server Action — everywhere except the login form, which stays a plain `action={...}` so that it works before React has hydrated. shadcn is a generator rather than a dependency: the components land in `packages/ui/src/components` as ordinary source files of this repository, so the design system is versioned and reviewed along with everything else.

```
packages/ui/
  components.json            # what the shadcn CLI writes and where
  src/
    components/              # the primitives generated so far: alert-dialog, badge,
                             #   button, card, dialog, empty, field, input, label,
                             #   select, separator, sheet, skeleton, sonner, textarea
    lib/utils.ts             # cn() — clsx + tailwind-merge
    styles/globals.css       # tokens, dark theme, @source directives for Tailwind
```

The tokens are the only place colours and radii are defined; `apps/web/src/_app/styles/globals.css` is a single `@import "@repo/ui/globals.css"`. Tailwind is run by the PostCSS pipeline of `apps/web` and scans the sources named by the `@source` directives — the package itself, and the `app/` and `src/` of `apps/web`. The frontend is named there rather than globbed as `apps/*`: that pattern would also drag `apps/api/src` into the scan.

The faces are the one thing the tokens do not own: `apps/web` loads them with `next/font` into `--app-font-sans` / `--app-font-mono`, and the token file maps those onto `--font-sans` / `--font-mono`. The names differ on purpose — a token defined as `var(--font-sans)` would reference itself, and would then hold only while the `next/font` class outranks the `@layer theme` rule Tailwind emits for it.

Primitives are generated when a screen needs one, not up front: `button`, `sonner`, the `card`, `field`, `input`, `label` and `separator` the auth forms of phase 2 asked for, the `textarea` and `alert-dialog` the owner's listing form and its confirmation needed, the `badge` that names the four states of a booking, the `dialog`, `select` and `sheet` the catalogue's filters, its ordering and the mobile navigation are drawn with, and the `empty` and `skeleton` every screen that can answer with nothing — or has yet to answer at all — shares.

A new primitive is added by the CLI from inside the package, never written by hand:

```sh
cd packages/ui && pnpm dlx shadcn@latest add dialog
pnpm lint:fix                          # from the root: the generator formats its own way
```

The import is per file — `@repo/ui/components/dialog`; inside the package the components reach each other through the `imports` map (`#components/button`, `#lib/utils`). The theme is switched by `next-themes` through a class on `<html>`.

### Screens

Routing belongs to Next.js and everything else to Feature-Sliced Design, so each file under `apps/web/app` is a one-line re-export of a slice in `apps/web/src/_pages` — the rules are in [`apps/web/CLAUDE.md`](../apps/web/CLAUDE.md).

| Route                                     | What it is                                                                                                                                                 | Who sees it |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| `/`                                       | a search by city, dates and guests, the six newest stays, the demo sign-ins, and six of the project's highlights, each linking to its section of `/readme` | everyone    |
| `/readme`                                 | sections of the README and of `docs/`: the architecture, the decisions and what the home page's tiles are about                                            | everyone    |
| `/listings`                               | the catalogue: filters in the URL, keyset pages, cached and tagged                                                                                         | everyone    |
| `/listings/:id`                           | one listing, its calendar and the form that takes a hold or waits                                                                                          | everyone    |
| `/bookings`                               | Trips and Hosting (`?side=HOST`), keyset pages                                                                                                             | signed in   |
| `/bookings/:id`                           | one stay: the payment form for its guest's hold, the status polled until the webhook lands, cancelling                                                     | its readers |
| `/waitlist`                               | the ranges a user waits for, and those waited for on their listings (`?side=HOST`); an admin's, every one                                                  | signed in   |
| `/guests/:id/reviews`                     | what hosts said about one guest, for the guest and their hosts                                                                                             | signed in   |
| `/messages`                               | the caller's conversations, the most recent first                                                                                                          | USER        |
| `/messages/:id`                           | one thread, paged back from its end, and the reply box                                                                                                     | its 2 sides |
| `/notifications`                          | the caller's notifications, newest first, kept live by the stream                                                                                          | signed in   |
| `/login`, `/register`, `/forgot-password` | sign in or request a sign-up link                                                                                                                          | everyone    |
| `/profile`                                | the session as the API sees it, and "Sign out"                                                                                                             | signed in   |
| `/dashboard`                              | the caller's own listings                                                                                                                                  | USER        |
| `/dashboard/listings/new`, `…/:id`        | publishing, editing and retiring a listing; its photos                                                                                                     | USER        |

Every screen sits inside one shell (`apps/web/src/_app/layout`): a sidebar from `xl` up, the same list in a sheet behind the menu button below it, and a header with the theme and the two calls to action a stranger has. The shell reads `/auth/me` once for all three, and `currentUser()` is memoized for the render so the page under it does not ask again. A route that reads the API has a `loading.tsx` skeleton beside it, `notFound()` has a screen of its own, and there are two error boundaries — one under the shell and one that replaces the document when the shell itself cannot render.

On the catalogue the filters are the URL. Every one of them lives behind a "Filters" modal — a plain `GET` form, so submitting it is the browser navigating to the search it spells rather than an action keeping state in step — the ordering beside it is a box over the same four links, and what is applied is spelled out as chips, each of them a link to the same search without that filter. The price of the compact toolbar is that asking a question of your own needs JavaScript: without it the catalogue still reads, and a chip still takes a filter off a search somebody sent.

The stays screen is the same toolbar over a different list, and the two share what they can: the boxes, the chips and the ordering box live in `src/shared/ui`, while what is being filtered — the labels, the links, the parse of `searchParams` — stays in the slice of each screen. A card there carries one more link than the catalogue's does: "Stays here" is the `listingId` filter, which is how a host or an admin reaches it without typing a uuid into a box. A user sees their stays in two halves — "Trips", the ones they took, and "Hosting", the ones taken against their listings — as two links over `?side=HOST`.

The three catalogue routes are the first cached reads in the application: `GET /listings`, one listing and its availability are public and identical for every visitor, so they are stored under their URL and tagged, and a mutation of a listing or a booking invalidates the tags it actually changed. Everything personal — the session, a visitor's stays, an owner's own listings — is read `no-store` and never tagged, because the Data Cache is keyed by URL and shared with whoever asks next.

### Performance

The home page and the catalogue of the live demo scored 100 in all four Lighthouse categories — performance, accessibility, best practices and SEO — on both of PageSpeed Insights' profiles. Performance is the median: five runs of the home page on 2026-12-22, and eight of the catalogue with its 60 demo listings on 2026-12-25, after a warm-up and without the runs in which PageSpeed's connections to the site timed out (reports for [the home page](https://pagespeed.web.dev/analysis/https-staydesk-dev/jzs2f8ed1h60l074njkvb9?form_factor=mobile) and [the catalogue](https://pagespeed.web.dev/analysis/https-staydesk-dev-listings/5upyu706jbk868ybwb4zhv?form_factor=mobile), Lighthouse 13.9.0):

| Page        | Profile                        | Performance | FCP   | LCP   | TBT   | CLS | Speed Index |
| ----------- | ------------------------------ | ----------- | ----- | ----- | ----- | --- | ----------- |
| `/`         | Mobile (Moto G Power, Slow 4G) | 100         | 0.9 s | 0.9 s | 60 ms | 0   | 1.0 s       |
| `/`         | Desktop                        | 100         | 0.2 s | 0.2 s | 40 ms | 0   | 0.4 s       |
| `/listings` | Mobile (Moto G Power, Slow 4G) | 100         | 0.9 s | 0.9 s | 30 ms | 0   | 1.2 s       |
| `/listings` | Desktop                        | 100         | 0.2 s | 0.7 s | 10 ms | 0   | 0.6 s       |

The live demo's catalogue without the static map, measured on PageSpeed on 2026-12-22, scored 94 on desktop with an LCP of 1.4 s, a TBT of 80 ms and a Speed Index of 1.4 s: the first of Google's raster tiles was its largest paint, behind the map's script. The static picture is one request of about 150 KB in place of some thirty of Google's, about 500 KB, and the page weighs 640 KB instead of 987 KB.

One mobile run of the catalogue in five scored 91 on 2026-12-22; none of the eight on 2026-12-25 went below 99. When the catalogue's data is slow to reach the server, Next.js sends the skeleton (`loading.tsx`) before the list, and PageSpeed's mobile simulation ties a largest paint that comes after the skeleton to the page's scripts: 3.2 s instead of 0.9 s.

The table is from before the home page had a search and the newest stays on it, and before listings had photos; it is to be measured again on the live demo once that version is deployed. Until then, the version with photos was measured locally on 2026-12-27: Lighthouse on this repository's production builds with the seeded pictures and no maps key, the median of three runs, everything on one machine. Without a network between the parts these figures flatter the deployment; what they show is that a picture as the largest paint does not cost the score.

| Page            | Profile | Performance | FCP   | LCP   | TBT   | CLS | Speed Index |
| --------------- | ------- | ----------- | ----- | ----- | ----- | --- | ----------- |
| `/`             | Mobile  | 100         | 0.8 s | 0.8 s | 50 ms | 0   | 0.8 s       |
| `/`             | Desktop | 100         | 0.2 s | 0.3 s | 0 ms  | 0   | 0.2 s       |
| `/listings`     | Mobile  | 100         | 0.9 s | 1.8 s | 30 ms | 0   | 1.6 s       |
| `/listings`     | Desktop | 100         | 0.2 s | 0.4 s | 0 ms  | 0   | 0.4 s       |
| `/listings/:id` | Mobile  | 99          | 0.8 s | 1.7 s | 70 ms | 0   | 0.8 s       |
| `/listings/:id` | Desktop | 100         | 0.2 s | 0.4 s | 0 ms  | 0   | 0.2 s       |

Accessibility, best practices and SEO were 100 on all six.

Nothing on either was tuned for the score; it falls out of how the frontend is built:

- **The pages are HTML from the server.** Server Components render the home page's cards and the catalogue's as markup. Client JavaScript handles the shell's theme switch, menu and session check, plus the home page's search form and the catalogue's filter dialog, sort control and map. The catalogue's browser bundle also includes Zod for parsing API errors. A fresh cache entry lets the frontend serve catalogue data without a new request to the catalogue API.
- **Nothing is waiting to load.** The faces are the system ones (`packages/ui/src/styles/globals.css`), so no font file holds the first paint, and the largest paint of the home page on a phone is text, drawn with the first byte of CSS. The catalogue's map is the exception: on a desktop it stands beside the list from the first render. With `GOOGLE_MAPS_SIGNING_SECRET` set it is a static picture in the server's HTML, asked for with `fetchpriority="high"` and drawn with no script of Google's, and the live map loads only when the visitor reaches for it; without one the first of Google's raster tiles is the largest paint, waiting on the map's script rather than on the page. On a phone the map waits behind the "Map" button, so the largest paint is the first card.
- **Photos arrive small and in place.** A photo is a `<picture>` of AVIF and WebP in four widths, the widest for a photo over a whole retina screen, with `sizes` stated per grid, its box is reserved by its proportions and holds a 16-pixel placeholder until it loads. The first card and a listing's cover are asked for with `fetchpriority="high"`, the rest only when they are near the screen. The viewer that shows them whole, over the entire screen, is a carousel whose script loads with the first photo opened, and it fetches the photos on either side of the one shown before they are turned to.
- **Nothing moves.** The shell's size does not depend on the session, and whatever reads the API later has a skeleton of the same size, so the layout shift is 0. The catalogue's map is sized by the sticky toolbar's height, which an inline script measures before the first paint rather than after hydration, so the static picture centred in it stays where it was drawn.
- **Accessibility and SEO are the same work as the rest.** Labelled landmarks and sections, icons hidden from assistive technology, touch targets padded to size, metadata and JSON-LD on every public page, a sitemap.

These are lab numbers for two pages: PageSpeed has no field data for the site yet, and the signed-in screens score in the 90s ([lighthouse-2026-11-17.md](lighthouse-2026-11-17.md), measured on the earlier domain).

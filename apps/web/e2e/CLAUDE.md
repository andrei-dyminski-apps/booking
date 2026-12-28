# Browser suite

Moved here from "Checks" in `apps/web/CLAUDE.md`.

`e2e/specs/` holds the Playwright scenarios listed in `docs/e2e-scenarios.md`.
`e2e/support/` holds their shared fixtures and helpers. Run `pnpm test:browser` from the
root to run them in Chromium against the hermetic stack started by the Playwright config.
`e2e/stack.ts` defines the environment and `e2e/compose.yml` defines the containers.

- **A scenario's main path, never an edge case.** A test is a goal a visitor reaches when
  things go right; a refusal, a limit, a malformed input belongs to the API's e2e specs,
  the contract's Vitest suite or a spec here in `src/`, which prove it on every pull
  request at a fraction of the cost. Two refusals are in the
  list because only a browser sees them: the role gates, where a page could flash content it
  should not, and a listing edited by two, where the page is drawn again under an open form.
- **Written as a visitor reads the page**: roles, labels, the visible English text
  (`getByRole`, `getByLabel`), never a class, a test id or how the page is rendered, so a
  rewrite of caching or rendering leaves the suite standing.
- **Every page a test visits is checked**: `test` and `expect` come from `e2e/support/fixtures.ts`,
  never from `@playwright/test`. The fixture collects console errors, uncaught exceptions,
  failed requests and answers of `400` or more for the whole test, and fails a page reached
  and never passed to `pages.check()` — which runs axe and fails on serious and critical
  violations. Call it once the page's content is on the screen, not its skeleton, and on
  the page that shows it — `pages.check(page)` in a helper handed one, since each page is
  accounted for apart and a check of another visitor's says nothing of this one. A
  response the test provokes on purpose (a not-found page, a refusal) is declared first
  with `pages.expectResponse`.
- **Tests do not depend on each other.** The demo accounts (`e2e/support/demo.ts`) are only ever
  signed in to; a test that changes an account registers its own. Each attempt of each test
  sends an address of its own in `x-forwarded-for`, which the stack's API believes
  (`TRUST_PROXY=1` there, and nowhere else), so the rate limiter counts every test apart and
  a retry starts clean. One worker, since the accounts are shared.
- **Cached reads share one bucket.** A read that goes into the Data Cache carries no
  `x-forwarded-for` (`serverHeaders` in `shared/api/http-client.ts`), so the API counts it
  against the frontend server's own address for the whole run — the global limit, or
  `CATALOGUE_READS` for the catalogue. It stays far below either because each URL reaches
  the API once per run and is answered from the cache after; a scenario that pages through
  many distinct catalogue URLs is where to look first if a cached read starts coming back
  `429`.
- **The address is added by a route on the frontend's origin**, never by
  `extraHTTPHeaders`, which the browser sends everywhere — to Stripe too, once a scenario
  pays, where a header outside the CORS safelist forces a preflight. A route does not see
  `page.request`, so a test that reads the API itself does it through the page
  (`page.evaluate` with `fetch`), where the header and the session come along.
- **The servers' output goes to `test-results/servers/`** (`api.log`, `web.log`,
  `stripe.log`), not into the reporter's: Playwright empties that directory before it
  starts them, and CI keeps it as an artifact of its own when a run fails (the traces travel
  in the HTML report). An API that never came up says why in `api.log`.
- **A CI run stops itself after eight minutes** (`globalTimeout`), inside the job's ten, so a
  hang still leaves its report and logs — a live run after forty, inside its workflow's
  fifty.
- **The service worker is blocked** (`serviceWorkers: "block"` in `playwright.config.ts`):
  what a worker fetches passes no route of the context — neither the address of each test nor
  the Stripe stand-in — and it answers every page load. `offline.spec.ts`, the scenario that
  proves the worker, is the one that lets it in.
- **Two projects: `desktop` runs every scenario, `phone` (a Pixel 7) only what a narrow
  screen changes** — the navigation and the catalogue up to a listing's page. Below `xl`
  the shell draws its navigation in a sheet behind the menu button instead of the sidebar,
  so a scenario that walks the menu goes through `openFromMenu`, `expectCurrentSection`,
  `expectSignedInAs`, `checkMenu` and `signOutFromMenu` (`e2e/support/shell.ts`), which read the page's
  width and take the sidebar on a wide one and the sheet on a narrow one; `sidebarLink` is
  for a scenario that runs on the desktop alone. A new scenario joins the phone only when
  what it proves looks different on one.
- **The reader's clock is fixed** in `playwright.config.ts` (`Pacific/Auckland`, far from
  UTC), so a moment drawn on the server's clock instead of the reader's shows up.
- **Stripe is played by a stand-in** (`e2e/stripe/`), started by the config beside the two
  servers. The API's Stripe client is pointed at it (`STRIPE_STAND_IN_URL`, see
  `apps/api/CLAUDE.md`), and a route of the fixture's context sends the browser's
  `js.stripe.com` script and `api.stripe.com` calls there too: the script is Stripe.js as
  the stand-in plays it (`stripe-js.ts`), loaded by `loadStripe` under the page's CSP, so the
  payment form is the production one. It accepts the card, authorizes, is captured, refunds,
  and reports each step to the API's webhook signed with its secret, a refund a moment
  after its answer. Anything else bound for a Stripe host is aborted, which fails the test
  as a failed request. Stripe's card boxes are not drawn and not typed into: a scenario
  presses "Pay". It plays the main path only — a declined card and 3-D Secure are a
  payment's edge cases — and answers a call it does not play with a `404`. Such a call, and
  a delivery the API did not take, a request without a key and a failure of its own, is
  kept as a problem the fixture drains after every test and `e2e/global-teardown.ts` once
  more after the last, failing on any: a background call of the API's that no page shows
  fails the run too, and a new call of the application's has to be taught to the stand-in
  first. A drain waits a few seconds for the webhook deliveries still under way, so a
  refund reported late fails the test that made it; one still undelivered then is a problem
  of that test and is given up.
- **Three targets, picked by `E2E_TARGET`** (`e2e/target.ts`): the hermetic stack, the
  default and the CI check, `stripe` (`pnpm test:browser:stripe`), the same stack with
  Stripe's side real, and `live` (`pnpm test:browser:live`), the deployment — below. Where a scenario runs is a tag on its `test`, mirroring its mark in
  `docs/e2e-scenarios.md`: `EVERY_TARGET` (`@every-target`), `REAL_STRIPE_ONLY`
  (`@real-stripe-only`), or none for the hermetic stack alone — the safe default for a new
  one. Against Stripe only the tagged scenarios run, on the desktop alone, with no retries;
  the stand-in, its route and its drain are left out (`TARGET === "hermetic"` in
  `e2e/support/fixtures.ts`), and `stack.ts` takes the two Stripe keys from the root `.env` — test keys
  only — starts two `stripe listen` processes of the Stripe CLI (a dev dependency, run on
  the host since the API listens on 127.0.0.1), hands the API the secret the CLI keeps for
  the key, runs it with `NODE_ENV=production` and gives it a `STRIPE_SITE` new on every run.
  Production mode boots `PlatformCountryCheck`, so the sandbox of `.env` has to be a platform
  in `PAYOUT_PLATFORM_COUNTRY`; another one stops the API at start (`servers/api.log` says
  why).
  A stay is paid by typing the test card into Stripe's own form (`typeTestCard` in
  `e2e/support/stay.ts`); the frames Stripe draws its forms in are left out of the accessibility check
  (`STRIPE_FRAMES` in `e2e/support/fixtures.ts`), since their markup is Stripe's. A wait on Stripe's
  news — a payment confirmed, a refund recorded — goes through `providerWait` (`target.ts`),
  three times the hermetic one there, and a test gets two minutes rather than Playwright's
  thirty seconds (`timeout` in `playwright.config.ts`), or it would be cut off before its
  own waits ran out. The target writes to
  the sandbox, so it is run on purpose and never in CI.
- **The live target runs the `EVERY_TARGET` scenarios against the deployment**
  (`e2e/live.ts`), on the desktop, with no retries, starting nothing: `WEB_ORIGIN`
  (`stack.ts`) is the deployment's origin there, and a test gets three minutes. A scenario
  signs in as `GUEST` (`e2e/support/demo.ts`) — the demo guest on the local stacks, the suite's own
  guest on the deployment, whose demo accounts belong to its visitors — and its arranged
  host is the suite's own host there (`e2e/support/arrange.ts`); `ownGuest` (`e2e/support/session.ts`) is the
  guest of a scenario that changes the guest's account, registered locally and the
  suite's guest there, where an account registered for a scenario would leave its row
  behind even once deleted. Both accounts sign in with
  `E2E_LIVE_PASSWORD`. A scenario that needs anything else — a demo account it changes, the
  admin, a second guest, an account registered for it — stays untagged. The global setup
  (`live-setup.ts`) asks `/api/health`: a `404` Railway's edge marks `x-railway-fallback`
  is a stopped demo, and every scenario is skipped with a notice; any other failure fails
  the run. It then signs in to both accounts — written by the demo's seed where `E2E_LIVE_PASSWORD`
  is set, and failing the run when one is missing, refuses the password or is blocked —
  reads the day the guest joined, and sweeps what a run that died left behind; the
  teardown (`live-teardown.ts`) sweeps after the run (`sweep` in `live-demo.ts`: the
  guest's stays that can still be cancelled are cancelled, the host's listings retired),
  and does nothing after a setup that threw (`E2E_LIVE_READY`, set when it went through).
  A listing is retired there through the delete button of its edit screen, in a browser
  signed in with the host's session (`retireThroughPages`), the per-test teardown's
  included: that action marks the listing's cached page stale, a `DELETE` through the BFF
  does not, and on the deployment a page cached with no lifetime would outlive the run and
  keep offering the retired stay.
  The whole run is one visitor to the rate limiter, since Vercel writes `x-forwarded-for`
  itself: `prepare` in `e2e/support/fixtures.ts` routes nothing there, and the run keeps a pace
  instead (`pace.ts`) — every sign-in, through a page (`signInThroughForm`), an
  arrangement or the global setup, first takes one of eight slots a minute, before the
  press rather than inside it so the wait never runs out an `expect`, and a test that
  starts while a route's budget is low waits for that route's window to turn. The limiter
  counts each route apart, so what a route has left is read off every answer of the BFF —
  the pages', the arrangements' and the global setup's; what a server render asks the API
  (`/auth/me`) never reaches the browser and goes unwatched. The pace is kept in a file,
  since a failed test restarts the worker and the setup and teardown are processes of their
  own — one file for the machine that outlives the run, since the limiter remembers the
  address and a run started right after another still meets its sign-ins. Nothing a live
  run keeps holds the password: no trace and no HTML report there (`playwright.config.ts`),
  and the workflow uploads the screenshots and videos without the error context. A text a
  scenario finds by on the suite's accounts is new on every attempt, since they keep every
  earlier run's stays, threads and reviews. It runs from `.github/workflows/live.yml`, on a
  schedule and on demand, never as a pull request check.
- **State a scenario should not click its way to is arranged first** (`arrange` in
  `e2e/support/fixtures.ts`, `e2e/support/arrange.ts`), by the application's own HTTP surface through the
  BFF and never by writing to the database, so the arrangement works on every target. It
  sends an address of its own, apart from the test's pages, so a scenario that arranges a
  lot does not spend the API's per-minute limit its pages count against.
  `arrange.listing()` registers a host of the test's own (on the deployment, signs in to
  the suite's host) and creates a listing for it, and
  `arrange.host()` hands over that host's address and password, for a scenario where the
  host signs in too; every listing the host still has when the test ends — one made through
  the pages included — is retired. A scenario that books has one, so no two tests meet on a
  night and a retry never meets its failed attempt's hold; its title is new on every
  attempt too, since the stay a failed attempt left on a demo guest's list keeps its
  listing's title after the listing is retired. A stay that has begun rests on a
  listing whose check-in is at midnight on its today (`begunStayListing` in `e2e/support/stay.ts`), and
  a stay that is over is one of those ended early. A stay is always paid through the pages,
  never arranged.
- **A scenario meets the catalogue at an address nobody else has read.** A catalogue page
  is cached by URL, and one read while an arranged listing was on offer would keep showing
  it after it was retired. So a scenario reaches its listing by its own address, and one
  that reads the catalogue for its listings searches by a price no other listing has
  (`randomInt` per attempt, and the catalogue's own scenario in a band of prices per
  project, since the phone runs it again in the same stack), whose first read is fresh. On
  the deployment the cached pages outlive the run and visitors list stays of their own, so
  there a scenario that searches by price searches by the minute its attempt started,
  counted round a band of whole prices of its own far above what a visitor asks
  (`livePrice` and `LIVE_PRICE_BANDS` in `e2e/support/catalogue.ts`). A
  write marks the cached pages stale rather than emptying them, so the page served right
  after a change may be the one before it: `expectInCatalogue` (`e2e/support/catalogue.ts`) reloads
  until the change arrives, and so does a scenario reading a listing's calendar after
  somebody else's hold.
- **Two people at once are two browsers**: `another()` (`e2e/support/fixtures.ts`) opens a page in a
  fresh context with the project's options, its own address in `x-forwarded-for`, the same
  route to the Stripe stand-in and the same checks on every page — `pages.check(thatPage)`.
  A scenario that changes an account uses one of its own — the arranged host, or one
  `registerThroughForm` (`e2e/support/session.ts`) signs up — never a demo one.
- `e2e/*.spec.ts` are Playwright's, `src/**/*.spec.ts` Vitest's; neither runner picks up the
  other's files.

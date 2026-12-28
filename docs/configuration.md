# Configuration

The environment variables and the configs every package shares. The project itself is introduced in the [README](../README.md).

## Environment variables

All settings live in a single `.env` in the repository root — there are no per-app `.env` files inside `apps/*`.

| Variable                                      | What it sets                                                                  | Default                                                         |
| --------------------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `NODE_ENV`                                    | `production`: `Secure` cookies, JSON logs (not `pino-pretty`)                 | unset, set by the runtime                                       |
| `WEB_PORT`                                    | Next port (`apps/web`)                                                        | `3000`                                                          |
| `API_PORT`                                    | Nest port (`apps/api`)                                                        | `3001`                                                          |
| `API_HOST`                                    | the interface Nest listens on                                                 | `0.0.0.0`                                                       |
| `API_ORIGIN`                                  | API address the Next.js server forwards to (server-side only)                 | required, no fallback                                           |
| `NEXT_PUBLIC_SENTRY_DSN`                      | Browser and Next.js server DSN for `booking-web`, set at build time           | unset, monitoring off                                           |
| `NEXT_PUBLIC_SENTRY_ENVIRONMENT`              | Sentry environment for web, set at build time                                 | `NODE_ENV`                                                      |
| `SENTRY_DSN`                                  | Runtime DSN for `booking-api`                                                 | unset, monitoring off                                           |
| `SENTRY_ENVIRONMENT`                          | Sentry environment for the API                                                | `NODE_ENV`                                                      |
| `SENTRY_RELEASE`                              | Optional release override for builds and the API runtime                      | deployment Git SHA when available                               |
| `SENTRY_AUTH_TOKEN`                           | Build secret with access to upload source maps                                | unset, upload disabled                                          |
| `MAIL_SMTP_URL`                               | Local Mailpit SMTP URL. Unset on Railway.                                     | `smtp://localhost:1025`                                         |
| `MAIL_FROM`                                   | Sender address on the domain verified by Resend                               | `staydesk@mail.staydesk.dev`                                    |
| `MAIL_REPLY_DOMAIN`                           | Domain configured to receive thread replies                                   | `mail.staydesk.dev`                                             |
| `MAIL_SNAPSHOT_SECRET`                        | Stable secret that encrypts pending delivery requests                         | `JWT_REFRESH_SECRET`                                            |
| `RESEND_API_KEY`                              | Resend API key with send, inbound read and suppression read access            | production secret                                               |
| `RESEND_WEBHOOK_SECRET`                       | Signing secret for the mail webhook endpoint                                  | production secret                                               |
| `VAPID_SUBJECT`                               | Contact address the push services are given (`mailto:` or `https:`)           | unset: push off                                                 |
| `VAPID_PUBLIC_KEY`                            | Public VAPID key browsers subscribe to push with (`push:keys` makes a pair)   | unset: push off                                                 |
| `VAPID_PRIVATE_KEY`                           | Private VAPID key every push is signed with — all three or none               | unset: push off                                                 |
| `WEB_ORIGIN`                                  | origin(s) for CORS in Nest, several — comma-separated                         | `http://localhost:3000`                                         |
| `SITE_ORIGIN`                                 | the frontend's public address: canonical links, `og:url`, JSON-LD             | `VERCEL_PROJECT_PRODUCTION_URL`, else `localhost`               |
| `DEMO_PASSWORD`                               | Public demo account password: the seed, the sign-in form, the `/docs` example | Required for the seed, optional for the frontend                |
| `POSTGRES_USER`                               | user inside the Postgres container                                            | `booking`                                                       |
| `POSTGRES_PASSWORD`                           | password inside the Postgres container                                        | `booking`                                                       |
| `POSTGRES_DB`                                 | database name inside the Postgres container                                   | `booking`                                                       |
| `POSTGRES_PORT`                               | host port the Postgres container publishes                                    | `5432`                                                          |
| `DATABASE_URL`                                | PostgreSQL connection string for the application                              | see `.env.example`                                              |
| `REDIS_PORT`                                  | host port the Redis container publishes                                       | `6379`                                                          |
| `REDIS_URL`                                   | Redis for the hold-expiry queue and the event stream's pub/sub                | see `.env.example`                                              |
| `JWT_ACCESS_SECRET`                           | signing key of the access token                                               | required, no fallback                                           |
| `JWT_REFRESH_SECRET`                          | signing key of the refresh token — a different one on purpose                 | required, no fallback                                           |
| `JWT_ACCESS_TTL`                              | access token lifetime, seconds (also the cookie Max-Age)                      | `900`                                                           |
| `JWT_REFRESH_TTL`                             | refresh token lifetime, seconds                                               | `604800`                                                        |
| `AUTH_COOKIE_DOMAIN`                          | Domain of the auth cookies; empty means the host that set them                | empty                                                           |
| `TRUST_PROXY`                                 | trusted `X-Forwarded-For` entries — the rate limiter's key                    | `0`                                                             |
| `STRIPE_SECRET_KEY`                           | Stripe secret key (`sk_test_…`); the API opens, cancels and refunds payments  | required, no fallback                                           |
| `STRIPE_PAYMENT_WEBHOOK_SECRET`               | signs the webhook deliveries; `stripe listen` prints it locally               | required, no fallback                                           |
| `STRIPE_PAYOUT_WEBHOOK_SECRET`                | signs the deliveries about hosts' payout accounts (a separate destination)    | `STRIPE_PAYMENT_WEBHOOK_SECRET`; required in production         |
| `STRIPE_SITE`                                 | this deployment's name on its payments; another site's are left alone         | `local`; required in production                                 |
| `STRIPE_PUBLISHABLE_KEY`                      | Stripe.js key, read by the frontend server and handed to the form             | required, no fallback                                           |
| `GOOGLE_MAPS_API_KEY`                         | browser key for the maps, read by the frontend server and handed to them      | empty: no maps, text in their place                             |
| `GOOGLE_MAPS_MAP_ID`                          | Map ID (JavaScript, vector): catalogue price markers, the form's pin          | empty: price buttons in map overlays, a classic pin in the form |
| `GOOGLE_MAPS_SIGNING_SECRET`                  | Maps Static API signing secret: the catalogue's static map, server only       | empty: no static map, the live map loads at once                |
| `STRIPE_STAND_IN_URL`                         | the API sends every Stripe call to this local stand-in instead of Stripe      | empty; refused in production                                    |
| `STORAGE_BUCKET`                              | private S3 bucket of the listings' photos                                     | unset: no photos; all four or none                              |
| `STORAGE_REGION`                              | region of that bucket                                                         | unset: no photos                                                |
| `STORAGE_ACCESS_KEY_ID`                       | access key of the IAM user the API reads and writes the bucket as             | unset: no photos                                                |
| `STORAGE_SECRET_ACCESS_KEY`                   | secret of that key                                                            | unset: no photos                                                |
| `STORAGE_ENDPOINT`                            | origin of an S3-compatible store that is not AWS: the local container         | empty: AWS                                                      |
| `STORAGE_UPLOAD_ORIGIN`                       | origin the browser uploads photos to, admitted by the frontend's CSP          | empty: none admitted                                            |
| `DATA_CACHE_IN_MEMORY`                        | `true`: the frontend's Data Cache lives in the process, not `.next/cache`     | empty                                                           |
| `E2E_TARGET`                                  | the browser suite's target: `hermetic`, `stripe` (Stripe real) or `live`      | `hermetic`; set by `pnpm test:browser:stripe` / `:live`         |
| `E2E_LIVE_GUEST_EMAIL`, `E2E_LIVE_HOST_EMAIL` | verified inboxes of replacement live suite accounts                           | empty, defaults to the existing dedicated accounts              |
| `E2E_LIVE_PASSWORD`                           | password of the browser suite's two accounts on the live demo                 | empty; a repository secret, and the same on the Railway API     |
| `VERCEL_ENV`                                  | set by Vercel; `preview` lets its toolbar through the frontend's CSP          | empty, set by the platform                                      |
| `VERCEL_PROJECT_PRODUCTION_URL`               | set by Vercel; the production domain `SITE_ORIGIN` falls back to              | empty, set by the platform                                      |

The root scripts start turbo through `node --env-file-if-exists=.env`, so the variables reach the environment of both tasks. The same `.env` is read by `docker compose` — it sits next to `docker-compose.yml`, so `POSTGRES_*` and `REDIS_PORT` are substituted into the services without extra flags; compose declares defaults for them, so the database comes up even without a `.env`.

`POSTGRES_*` and `DATABASE_URL` describe the same connection from two sides — Compose cannot assemble a URL from parts. Change the user, the password, the database name or `POSTGRES_PORT` and you have to update both places, otherwise the container comes up one way and the application arrives another; `REDIS_PORT` and `REDIS_URL` are the same pair. Only the host side of a published port is a variable — inside the container the images listen on 5432 and 6379 as they always did. The API compares the two sides at boot (`apps/api/src/common/env-consistency.ts`) and refuses to start while they disagree, naming both values — a mismatch is otherwise a refused connection with nothing pointing at its cause. The check runs only where the `POSTGRES_*` parts are set, so a deployment that supplies a ready `DATABASE_URL` and nothing else is unaffected. It does not check that the URL reaches anything: the credentials of an already created database are fixed at the first initialization of the volume, so after a change you still need `docker compose down -v`.

A new variable has to be added in three places: `.env.example`, `globalEnv` in `turbo.json` and the table above. Without the `globalEnv` entry turbo will not account for it when computing the cache hash, and ESLint will report `turbo/no-undeclared-env-vars`. A variable the CI runner sets itself (`CI`, `GITHUB_ACTIONS`) goes into the task's `passThroughEnv` instead, and one the browser suite's global setup writes for its workers (`E2E_LIVE_STOPPED`, `E2E_LIVE_GUEST_JOINED` and `E2E_LIVE_READY`) is listed nowhere — neither is configuration.

`API_ORIGIN` is read on the server and on demand (`apps/web/src/shared/config/api-url.ts`). It is deliberately not a `NEXT_PUBLIC_` variable: the browser has no use for the address, because everything it sends reaches the API through the frontend's own `/api` proxy. So it is not inlined into the bundle, changing it is a restart rather than a rebuild, and a pipeline that passes it only to the runtime container is right. There is still no fallback — an unset value fails the request with its own name in the message rather than walking to `localhost`.

A trailing slash in the value is cut by `api-url.ts`, so `http://localhost:3001` and `http://localhost:3001/` behave the same.

`TRUST_PROXY` is the number of `X-Forwarded-For` entries the API may believe, and Express counts them from the right. That makes it the number of proxies that actually **append** to the header, not the number of hops a request makes — and the frontend proxy is not one of them, because it forwards the header exactly as it received it. What appends an entry is the proxy in front of the API, which sees the frontend server as an ordinary client. Locally there is none, hence `0`; on Railway there is one, and reaching past it to the address Vercel wrote takes `2`.

Never set it higher than the truth. One entry too many and `req.ip` stops being the client address and becomes a field the client fills in — with `TRUST_PROXY=1` and nothing actually appending, `curl -H 'X-Forwarded-For: 9.9.9.9'` picks its own bucket and the limit on `/auth/login` never fires.

## Shared configuration

Every package, `apps/api` included, inherits its configuration from `packages/*` — only what is genuinely package-specific is declared locally.

| Preset                                       | Used by                                                |
| -------------------------------------------- | ------------------------------------------------------ |
| `@repo/typescript-config/base.json`          | the base for the rest                                  |
| `@repo/typescript-config/nextjs.json`        | `apps/web`                                             |
| `@repo/typescript-config/nest.json`          | `apps/api`                                             |
| `@repo/typescript-config/react-library.json` | `packages/ui`                                          |
| `@repo/eslint-config/base`                   | the base for the rest, directly — `packages/contracts` |
| `@repo/eslint-config/next-js`                | `apps/web`                                             |
| `@repo/eslint-config/nest-js`                | `apps/api`                                             |
| `@repo/eslint-config/react-internal`         | `packages/ui`                                          |

Hence the rules shared across the repository: TypeScript in strict mode with `noUncheckedIndexedAccess`, ESLint with `--max-warnings 0`, Prettier with a single config in the root (`.prettierrc`) — which is also wired into ESLint through `eslint-plugin-prettier`, so formatting is both checked and fixed by the linter. A rule everyone needs goes into the shared preset, not into a single package.

The `nest.json` preset adds what Nest cannot work without: decorators with metadata (`experimentalDecorators`, `emitDecoratorMetadata`), a CommonJS environment and `outDir`. The `nest-js` preset enables type-aware linting (`recommendedTypeChecked`) and the node/jest globals.

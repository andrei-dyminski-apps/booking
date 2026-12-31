# Deployment and operations

Vercel, Railway, and what a release needs. The project itself is introduced in the [README](../README.md).

## Deployment

`apps/web` on Vercel, `apps/api` on Railway. The two are different sites however the domains are arranged, and a preview deployment on a throwaway `*.vercel.app` hostname is a different site again — which is why the browser never talks to the API directly. It calls `/api/...` on the frontend, `apps/web/app/api/[...path]/route.ts` forwards the request, and the session it holds is a first-party cookie of whatever hostname it happens to be visiting.

That removes three deployment problems rather than one. There is no `SameSite=None` for Safari's tracking prevention to drop. There is no CORS to keep in step with a list of origins. And a preview deployment can be pointed at any API and still log in, instead of needing a staging backend of its own.

`.railway/railway.ts` describes the API service as [Railway Infrastructure as Code](https://docs.railway.com/infrastructure-as-code); the `railway` devDependency is the SDK it imports. Railway's Root Directory stays the repository root — pnpm workspaces do not build from a subdirectory — so the service is narrowed by its commands instead:

- `buildCommand` filters turbo down to `@repo/api`, which builds `@repo/contracts` on the way;
- `watchPatterns` keeps a frontend-only push from redeploying the backend;
- `preDeploy` runs `db:deploy` before the new instance starts — committed migrations only, never `migrate dev`;
- the Node major is pinned by `devEngines.runtime` (`26`, the one CI runs) and `engines.node` (`26.x`) in the root `package.json`. Railpack reads `devEngines.runtime` first; pnpm leaves both alone, since neither sets `onFail` or `engineStrict`, so a local Node 24 installs with a warning at most;
- `healthcheck` is `/health`, which answers `200` only once the new instance reaches Postgres and Redis, so Railway keeps the old one serving until it does;
- the API writes its logs to stdout as JSON lines (pino):
  - only because `NODE_ENV` is `production` — anything else pretty-prints them through `pino-pretty`, a dev dependency, and fails at boot where dev dependencies were not installed;
  - every line names its level (`"level":"error"`, which Railway colours and `@level:error` finds) and states its time in ISO 8601, a boot that fails included; the route-by-route listing Nest prints at every boot is left out;
  - one line per request with its id, method, path, status and time. `userId` and `responseTime` are top-level fields Railway's log view filters by (`@userId:…`); the request's own sit nested under `req` and `res`, which Railway does not document filtering into;
  - an `X-Request-Id` the caller sends is kept and every answer names its own, so a failed request can be found by the id in its headers. The frontend's BFF names every browser request with an id of its own before forwarding it — one a browser sent is dropped — and logs it with a line of its own on Vercel, beside Vercel's `x-vercel-id`, so the id a user quotes from an answer finds both halves;
  - a Redis that cannot be reached is two lines per client — a warning when the queue, worker or event connection loses it and a line when it has it back — rather than a stack per reconnect attempt on stderr;
- `start` is a plain `node` on `apps/api/dist/main`: the port comes from Railway's `PORT` and the host from `API_HOST`, both of which `src/main.ts` already reads. Not `pnpm start` — that keeps pnpm and the Nest CLI resident beside the API, about 180 MB of memory doing nothing. `--max-semi-space-size=2` caps V8's young generation at 2 MB: since Node 24 it is sized from the memory the container can see and is not given back after a burst, which held the API about 80 MB above its working set; measured on Node 26 the cap brings it from ~270 MB to ~190 MB with no change in request throughput.

The file exports the partial `api`, so it owns only the resources it declares: Postgres and Redis live in the same project but stay managed in the dashboard, and an apply never deletes them. A change to the file reaches Railway through the CLI rather than a push — `railway config plan`, then `railway config apply` once the plan shows only the intended changes.

The API replica runs in `us-east4-eqdc4a` (Virginia), next to Vercel's default function region `iad1` (Washington, D.C.): the frontend proxies every browser call to the API, so the two are kept in neighbouring data centres. Postgres and Redis are not part of the file and have to be moved to the same Railway region in the dashboard, otherwise the API crosses an ocean on every query. The Vercel Node major is pinned by `engines.node` (`26.x`) in `apps/web/package.json` — Vercel reads it from the project's Root Directory, not from the repository root — and overrides the Node.js Version setting of the dashboard. The Vercel region is pinned in `apps/web/vercel.json` (`regions`), which Vercel reads only when the project's Root Directory is `apps/web`; the same setting lives in the dashboard under Settings → Functions → Function Region, and the file wins over it.

Postgres is a service in the same Railway project, and `DATABASE_URL` is set as a reference to it (`${{Postgres.DATABASE_URL}}`) rather than copied — the credentials then survive a rotation. The rest of the variables of [Configuration](configuration.md#environment-variables) are set by hand; the JWT secrets are generated (`openssl rand -hex 32`), not taken from `.env.example`.

Stripe needs one more step on each side. The webhook endpoint is registered in the Dashboard at `https://<api>/payments/webhook` for `payment_intent.amount_capturable_updated`, `payment_intent.succeeded`, `charge.refunded`, `refund.failed`, `charge.dispute.created` and `charge.dispute.closed`, and its signing secret becomes `STRIPE_PAYMENT_WEBHOOK_SECRET` on Railway beside `STRIPE_SECRET_KEY` and a `STRIPE_SITE` of the deployment's own (`production`); a second destination, "Your account" with the thin events `v2.core.account[configuration.recipient].capability_status_updated` and `v2.core.account[requirements].updated`, goes to `https://<api>/payouts/webhook` and its secret to `STRIPE_PAYOUT_WEBHOOK_SECRET`; `STRIPE_PUBLISHABLE_KEY` goes to Vercel, as a runtime variable like `API_ORIGIN`. Both destinations deliver in the API version the API pins (`STRIPE_API_VERSION` in `apps/api/src/payment/infrastructure/stripe.ts`); the API logs a warning when an event arrives in another.

The site lives at `staydesk.dev`, a domain of the Vercel project with `www.staydesk.dev` redirecting to it. `.dev` is on the browsers' HSTS preload list as a whole, so the domain answers over HTTPS only, from the first visit; Vercel issues the certificate. Nothing in the code names the domain: `SITE_ORIGIN` is set to `https://staydesk.dev` on Vercel — the canonical links, the shared links and the JSON-LD are built on it — and `WEB_ORIGIN` on Railway, for `/docs`. The session cookie, the BFF and Stripe's `return_url` all follow the host the page is open on, so a preview on `*.vercel.app` keeps working beside it.

On the Vercel side `API_ORIGIN` is a runtime variable of the frontend — it is read on the server, never inlined into the bundle, so a changed API address is a redeploy without a rebuild. `TRUST_PROXY` on the Railway side has to account for the extra `X-Forwarded-For` entry the frontend server's own request produces, or the rate limiter buckets every visitor together.

While nobody uses the deployment, its Railway services can be stopped so they bill no compute, and started again later; volumes keep the data in between. `scripts/railway-power.sh` does it for the project the Railway CLI is linked to (`railway login`, `railway link`): with no arguments it asks what to do, otherwise it takes `stop`, `start` or `status` and optionally the service names (by default `Postgres Redis @repo/api`, started in that order and stopped in reverse). Stopping removes each service's latest deployment, so starting deploys it again from its source — the image for Postgres and Redis, the latest commit of the tracked branch for the API.

It needs the Railway CLI, installed once with `npm i -g @railway/cli`. The root scripts wrap it.

Interactive menu — stop, start or status:

```sh
pnpm railway
```

Status of the linked project:

```sh
pnpm railway:status
```

Stop every service (`railway down`, after a confirmation):

```sh
pnpm railway:stop
```

Start every service again (`railway redeploy`):

```sh
pnpm railway:start
```

Service names narrow any of the three to those services:

```sh
pnpm railway:start api
```

### Sentry

Set `NEXT_PUBLIC_SENTRY_DSN` for `booking-web` on Vercel. Set `NEXT_PUBLIC_SENTRY_ENVIRONMENT` to `production` for Production and `preview` for Preview if monitoring is enabled there. Next.js uses `/api/monitoring` to forward browser events to the configured project under the site's CSP. The SDK uploads Next.js source maps during the Vercel build when `SENTRY_AUTH_TOKEN` is available.

Set `SENTRY_DSN` for `booking-api` and `SENTRY_ENVIRONMENT=production` on Railway. The Railway build runs `pnpm --filter @repo/api sentry:sourcemaps` after Turbo so Debug IDs are injected into the deployed JavaScript. Set `SENTRY_AUTH_TOKEN` on both build platforms through their secret settings. The upload step uses the matching project on each platform.

With a DSN set, the Next.js server samples all traces when its Sentry environment is `development` and 10% otherwise. The API samples 10% in `NODE_ENV=production` and all traces otherwise. It never traces `GET /events`: the stream stays open for minutes and checks its session on every heartbeat, which Sentry would report as an N+1 query. The browser SDK reports errors through `/api/monitoring`. Browser tracing is disabled. Use the `correlation.request_id` field on a captured HTTP error to find its Vercel or Railway log. Keep real DSNs empty in regular local runs and CI.

### The bucket for photos

The photos of listings live in a private S3 bucket in `us-east-1`, beside the API and the functions. Everything it needs is set once with the AWS CLI, under an administrator's profile; with the `STORAGE_*` variables empty the deployment simply has no photos.

```sh
BUCKET=<name>
SITE=https://staydesk.dev

aws s3api create-bucket --bucket "$BUCKET" --region us-east-1

# Nothing in it is public by address: the site serves the photos.
aws s3api put-public-access-block --bucket "$BUCKET" --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true

# Where a browser may upload from: the site, the previews, a local frontend.
aws s3api put-bucket-cors --bucket "$BUCKET" --cors-configuration '{
  "CORSRules": [{
    "AllowedOrigins": ["'"$SITE"'", "https://*.vercel.app", "http://localhost:3100"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["content-type"],
    "MaxAgeSeconds": 3600
  }]
}'

# A net under the API's own sweep: an upload nobody finished is gone after a week.
aws s3api put-bucket-lifecycle-configuration --bucket "$BUCKET" --lifecycle-configuration '{
  "Rules": [{
    "ID": "expire-uploads",
    "Status": "Enabled",
    "Filter": { "Prefix": "uploads/" },
    "Expiration": { "Days": 7 },
    "AbortIncompleteMultipartUpload": { "DaysAfterInitiation": 1 }
  }]
}'
```

`https://*.vercel.app` is anybody's Vercel project, not only this one's. That is enough: CORS decides which pages may read an answer, while what lets a file in is the address the API signed for one object, one type and one length, five minutes long.

The API has an IAM user of its own, which can do nothing but work with the objects of this bucket. `s3:ListBucket` is there for one reason: without it S3 answers `403` for an object that is missing, and the API could not tell that from a bucket it may not read.

```sh
aws iam create-user --user-name staydesk-api
aws iam put-user-policy --user-name staydesk-api --policy-name photos --policy-document '{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
      "Resource": "arn:aws:s3:::'"$BUCKET"'/*"
    },
    {
      "Effect": "Allow",
      "Action": "s3:ListBucket",
      "Resource": "arn:aws:s3:::'"$BUCKET"'"
    }
  ]
}'
aws iam create-access-key --user-name staydesk-api
```

Turning photos on takes three steps after a release that has them:

1. On the Railway API service set `STORAGE_BUCKET`, `STORAGE_REGION`, `STORAGE_ACCESS_KEY_ID` and `STORAGE_SECRET_ACCESS_KEY` — all four, or the API does not start.
2. On Vercel set `STORAGE_UPLOAD_ORIGIN` to `https://<bucket>.s3.us-east-1.amazonaws.com`, for the previews too, and redeploy. Without it the form offers no upload, since the browser would refuse to send one.
3. Put the demo's pictures into the bucket once, with the four `STORAGE_*` variables of the deployment in the environment and `STORAGE_ENDPOINT` empty: `pnpm photos:seed <folder>`. Then `pnpm db:seed:railway` (below) writes the rows that show them.

### A release that adds a photo width

A photo's files are made once, from an original that is then deleted, so a width added to `PHOTO_WIDTHS` is missing for every photo already prepared, and such a photo shows as broken wherever a browser picks that width. The releases that add 2880 and 672 are of that kind. Since the deployment holds demo data only, the photos are replaced rather than converted:

1. From the release's checkout, run `pnpm photos:seed <folder>` as in step 3 above. It may be done before the deploy. It skips the pictures the bucket's `photos/seed-index.json` names: the release that adds 2880 changes every picture of the demo, so all of them are put, but a width added over the same pictures needs that file deleted from the bucket first.
2. Deploy the release, the API before the frontend where it matters: the previous API refuses the new width by name, even with the file in the bucket. A merge into `main` starts both deployments at once, so if Vercel finishes first, photos are broken where the new width is picked until Railway's is up; no cache keeps the refusal, so it passes by itself.
3. Run `pnpm db:seed:railway` (below). It deletes every listing with its photos, visitors' uploads included, and writes rows for the new pictures.

The release that adds 672 keeps the demo's pictures, so with `photos/seed-index.json` deleted and step 1 done before the deploy the demo has the new width as soon as the new API is up; step 3 is then for the photos visitors uploaded alone. Without step 1 first, the old photos are broken where the new width is picked: 2880 on wide and retina screens, 672 on phones and in narrow columns. A local bucket and database need steps 1 and 3 too, the last as `pnpm db:seed`.

### Seeding the deployed database

The deployment is a portfolio demo, so its database can be reset to the demo data. Migrations are applied by the API's `preDeploy` step; the seed is not, and runs inside the API's container, where the private `DATABASE_URL` works and the database needs no public address:

```sh
pnpm db:seed:railway
```

The script is `railway ssh --service @repo/api -- pnpm --filter @repo/api db:seed`, so it needs the Railway CLI logged in and linked (see above), a running deployment of the API, and an SSH key registered with Railway (`railway ssh keys`). It asks for no confirmation. The seed runs from the dev dependencies (`prisma`, `ts-node`) that the image keeps unless `RAILPACK_PRUNE_DEPS` is turned on for the service.

The seed deletes every review, booking, conversation, listing and user before writing, so anything visitors created goes too, and restores the demo logins with `DEMO_PASSWORD`. Set the same value on the Railway API service and on Vercel to enable prefilled sign-in. It writes the live browser suite's two accounts too when `E2E_LIVE_PASSWORD` is set on the Railway API service, with the value of the repository secret; without it a reseed leaves that suite nobody to sign in as, and its next run fails. Payment events and refund failures are not touched — they carry no foreign key that would stop the delete, so a reseed neither fails on them nor clears them. The stays are dated from the day the seed runs — run it again when the demo bookings have aged into the past.

### Resetting the deployed database before a release

Since the deployment holds demo data only, a migration may add a required column with no default and no backfill. It then runs only over an empty table, and `preDeploy` fails while the demo rows are there. `20261130120000_add_listing_address` is the first one of that kind: `listings.address` is `NOT NULL`, and the demo listings have none. `20261202193515_add_listing_map_point` is the second: `map_latitude` and `map_longitude` are drawn from the exact coordinates of the address, which older addresses may lack. Releasing a migration like that takes three steps, in this order:

1. Before the release reaches Railway, empty the database from the deployment still running. Every table is dropped and the migrations that deployment knows are applied again:

   ```sh
   railway ssh --service @repo/api -- pnpm --filter @repo/api exec prisma migrate reset --force
   ```

2. Deploy the release. `preDeploy` applies the new migration to the empty tables.
3. Write the demo data back with `pnpm db:seed:railway` (above).

Between steps 1 and 3 the demo has no accounts and no listings. Like the seed, the reset wipes everything visitors created, so it is run only on purpose.

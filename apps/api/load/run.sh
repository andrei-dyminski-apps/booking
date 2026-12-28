#!/usr/bin/env bash
# The load test: 200 guests racing for the same nights (`booking-rush.ts`), against the
# production build of the API on a Postgres and a Redis of its own (`compose.yml`), all of
# it started here and removed at the end. `pnpm test:load` from the root builds the API first.
set -euo pipefail

cd "$(dirname "$0")/.."

export LOAD_API_PORT=3301
compose=(docker compose -f load/compose.yml)
log="$(mktemp)"
api=""

cleanup() {
  local status=$?
  trap - EXIT
  if [[ -n "$api" ]]; then
    kill "$api" 2>/dev/null || true
    wait "$api" 2>/dev/null || true
  fi
  "${compose[@]}" --profile k6 down --volumes >/dev/null 2>&1 || true
  if [[ $status -ne 0 ]]; then
    echo "The end of the API's log ($log):" >&2
    tail -n 20 "$log" >&2
  else
    rm -f "$log"
  fi
  exit "$status"
}
trap cleanup EXIT

# Everything the API reads is stated here, so nothing of the root .env decides a run, and
# Stripe is an address nothing listens on: a hold never calls it.
export NODE_ENV=development
export API_PORT="$LOAD_API_PORT" API_HOST=0.0.0.0 PORT=""
export WEB_ORIGIN=http://localhost:3300 SITE_ORIGIN=http://localhost:3300
export POSTGRES_USER=booking POSTGRES_PASSWORD=booking POSTGRES_DB=booking_load POSTGRES_PORT=5434
export DATABASE_URL="postgresql://booking:booking@localhost:5434/booking_load"
export REDIS_PORT=6381 REDIS_URL=redis://localhost:6381
export JWT_ACCESS_SECRET=load-access-secret JWT_REFRESH_SECRET=load-refresh-secret
export JWT_ACCESS_TTL=900 JWT_REFRESH_TTL=604800 AUTH_COOKIE_DOMAIN=""
# k6 sends an address of its own per guest, so each has a bucket of the rate limiter. A value
# nobody should copy: anywhere else it lets a client pick its own bucket.
export TRUST_PROXY=1
export STRIPE_STAND_IN_URL=http://127.0.0.1:9 STRIPE_SECRET_KEY=sk_test_load STRIPE_SITE=load
export STRIPE_PAYMENT_WEBHOOK_SECRET=whsec_load STRIPE_PAYOUT_WEBHOOK_SECRET=""
export MAIL_SMTP_URL=smtp://127.0.0.1:9 MAIL_FROM=staydesk@mail.load.example
export MAIL_REPLY_DOMAIN=mail.load.example MAIL_SNAPSHOT_SECRET=""
export RESEND_API_KEY="" RESEND_WEBHOOK_SECRET=""
export STORAGE_BUCKET="" STORAGE_REGION="" STORAGE_ACCESS_KEY_ID="" STORAGE_SECRET_ACCESS_KEY="" STORAGE_ENDPOINT=""
export VAPID_PUBLIC_KEY="" VAPID_PRIVATE_KEY="" VAPID_SUBJECT=""
export SENTRY_DSN="" SENTRY_ENVIRONMENT="" SENTRY_RELEASE=""

"${compose[@]}" up --detach --force-recreate --wait
pnpm run db:deploy
node -r ts-node/register load/seed.ts

node dist/main >"$log" 2>&1 &
api=$!

"${compose[@]}" run --rm --quiet-pull k6

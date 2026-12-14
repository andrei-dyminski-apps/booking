#!/bin/sh
set -eu

if [ -z "${SENTRY_AUTH_TOKEN:-}" ]; then
  exit 0
fi

export SENTRY_ORG=andrei-dyminski-apps
export SENTRY_PROJECT=booking-api

# Missing source maps must never block a release: Sentry being slow or down, or its CLI
# failing, is no reason to keep the API from deploying.
if ! sentry sourcemap inject dist --ignore 'generated/**'; then
  echo "Sentry source map inject failed; deploying without source maps" >&2
  exit 0
fi

sentry sourcemap upload dist --no-rewrite --no-wait --ignore 'generated/**' ||
  echo "Sentry source map upload failed; deploying without it" >&2

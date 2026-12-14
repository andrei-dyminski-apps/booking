import * as Sentry from "@sentry/nextjs";
import { SENTRY_TUNNEL, sentryOptions } from "./sentry-options";

if (sentryOptions.dsn) {
  const apiOrigin = process.env.API_ORIGIN;

  Sentry.init({
    ...sentryOptions,
    tracePropagationTargets: apiOrigin ? [apiOrigin] : [],
    integrations: [
      Sentry.serveTunnelIntegration({ path: SENTRY_TUNNEL, intercept: false }),
    ],
  });
}

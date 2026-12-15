import * as Sentry from "@sentry/nextjs";
import { SENTRY_TUNNEL, sentryServerOptions } from "./sentry-options";

if (sentryServerOptions.dsn) {
  const apiOrigin = process.env.API_ORIGIN;

  Sentry.init({
    ...sentryServerOptions,
    tracePropagationTargets: apiOrigin ? [apiOrigin] : [],
    integrations: [
      Sentry.serveTunnelIntegration({ path: SENTRY_TUNNEL, intercept: false }),
    ],
  });
}

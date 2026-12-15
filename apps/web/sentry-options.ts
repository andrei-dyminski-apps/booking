import type { ErrorEvent } from "@sentry/nextjs";

const environment =
  process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT || process.env.NODE_ENV;

export const sentryOptions = {
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  environment,
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
    databaseQueryData: false,
    queues: false,
    stackFrameVariables: false,
  },
  beforeBreadcrumb: () => null,
  beforeSend(event: ErrorEvent, hint: { originalException?: unknown }) {
    // A response with a request ID came through Nest or the BFF, which report their 5xx.
    const error = hint.originalException;
    if (
      error instanceof Error &&
      error.name === "ApiResponseError" &&
      (("status" in error &&
        typeof error.status === "number" &&
        error.status < 500) ||
        ("requestId" in error && typeof error.requestId === "string"))
    ) {
      return null;
    }

    delete event.request;
    delete event.extra;
    delete event.user;
    return event;
  },
};

export const sentryServerOptions = {
  ...sentryOptions,
  tracesSampleRate: environment === "development" ? 1 : 0.1,
};

export const SENTRY_TUNNEL = "/api/monitoring";

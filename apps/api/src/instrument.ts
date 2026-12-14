import * as Sentry from "@sentry/nestjs";

const dsn = process.env.SENTRY_DSN;

// The SDK wraps the `process` of every `@Processor` and captures each throw, retries and
// `RetryLaterError` included. `reportJobFailure` reports the jobs that failed for good.
const BULLMQ_PROCESS_MECHANISM = "auto.queue.nestjs.bullmq";

if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV,
    release: process.env.SENTRY_RELEASE || process.env.RAILWAY_GIT_COMMIT_SHA,
    tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 1,
    tracePropagationTargets: [],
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
    beforeSend(event) {
      if (
        event.exception?.values?.some(
          (value) => value.mechanism?.type === BULLMQ_PROCESS_MECHANISM,
        )
      ) {
        return null;
      }

      delete event.request;
      delete event.extra;
      delete event.user;
      return event;
    },
  });
}

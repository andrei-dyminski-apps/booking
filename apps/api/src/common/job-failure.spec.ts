import { captureException, logger as sentryLogger } from "@sentry/nestjs";
import { UnrecoverableError } from "bullmq";
import { logJobFailure, reportJobFailure } from "./job-failure";
import { RetryLaterError } from "./retry-later.error";

jest.mock("@sentry/nestjs", () => ({
  captureException: jest.fn(),
  logger: { error: jest.fn() },
}));

class HeldElsewhereError extends RetryLaterError {}

const job = {
  name: "refund-cancellation",
  id: "refund-1",
  attemptsMade: 1,
  opts: { attempts: 5 },
};

describe("logJobFailure", () => {
  const logged: { level: "warn" | "error"; message: string; stack?: string }[] =
    [];
  const logger = {
    warn: (message: string) => {
      logged.push({ level: "warn", message });
    },
    error: (message: string, stack?: string) => {
      logged.push({ level: "error", message, stack });
    },
  };

  beforeEach(() => {
    logged.length = 0;
  });

  it("logs a run that found the lease taken as a warning, without a stack", () => {
    logJobFailure(logger, job, new HeldElsewhereError("held by another run"));

    expect(logged).toEqual([
      {
        level: "warn",
        message:
          "Job refund-cancellation (refund-1) failed on attempt 1 of 5: held by another run",
      },
    ]);
  });

  it("logs any other failure as an error with its stack", () => {
    const error = new Error("api_connection_error");

    logJobFailure(logger, job, error);

    expect(logged).toEqual([
      {
        level: "error",
        message:
          "Job refund-cancellation (refund-1) failed on attempt 1 of 5: api_connection_error",
        stack: error.stack,
      },
    ]);
  });
});

describe("reportJobFailure", () => {
  beforeEach(() => jest.clearAllMocks());

  it("preserves the error details while capturing a fresh exception for a permanent failure", () => {
    const error = new UnrecoverableError("The gateway rejected the job");

    reportJobFailure(job, error);

    const capture = jest.mocked(captureException);
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture.mock.calls[0]?.[0]).not.toBe(error);
    expect(capture).toHaveBeenCalledWith(
      expect.objectContaining({
        message: error.message,
        name: error.name,
        stack: error.stack,
      }),
      {
        fingerprint: ["{{ default }}", "bullmq"],
        tags: { background_job: job.name },
      },
    );
  });

  it("names the request that queued the job beside the error, not in it", () => {
    const error = new UnrecoverableError("The gateway rejected the job");

    reportJobFailure(job, error, { requestId: "request-123" });

    expect(captureException).toHaveBeenCalledWith(
      expect.objectContaining({ message: error.message }),
      {
        fingerprint: ["{{ default }}", "bullmq"],
        tags: { background_job: job.name },
        contexts: { correlation: { request_id: "request-123" } },
      },
    );
  });

  it("waits until a retryable failure runs out of attempts", () => {
    const error = new Error("Temporarily unavailable");

    reportJobFailure(job, error);
    expect(captureException).not.toHaveBeenCalled();
    expect(sentryLogger.error).not.toHaveBeenCalled();

    reportJobFailure({ ...job, attemptsMade: job.opts.attempts }, error);
    expect(captureException).toHaveBeenCalledTimes(1);
    expect(sentryLogger.error).toHaveBeenCalledTimes(1);
  });
});

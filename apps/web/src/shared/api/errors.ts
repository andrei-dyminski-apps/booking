import type { ApiErrorIssue, ErrorCode, ErrorParams } from "@repo/contracts";

/**
 * The two errors the transport promises, apart from it: a form's error helpers tell them
 * apart by class, and a screen that draws a form without sending anything itself must not
 * download the transport and its schemas for that.
 */

/** The API never answered: it is down, DNS failed, the proxy could not reach it. */
export class ApiUnreachableError extends Error {
  constructor(cause: unknown) {
    super("API is unreachable", { cause });
    this.name = "ApiUnreachableError";
  }
}

/**
 * The API answered with a non-2xx status. `issues` is non-empty only for a failed
 * validation. `code` names the rule that refused (see `ERROR_CODES` in `@repo/contracts`),
 * so a branch on it is exhaustive over the list. It is `UNKNOWN_ERROR` for a code this build
 * has no word for (an API newer than the site) and for an answer outside the error
 * contract, which has none — either way the status and `message` are what is left to read.
 * `params` is what the rule knew when it refused — what is still open on an account, say —
 * as untrusted as the rest of the body: a caller parses the shape it expects.
 */
export class ApiResponseError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly issues: readonly ApiErrorIssue[] = [],
    readonly code: ErrorCode = "UNKNOWN_ERROR",
    readonly params: ErrorParams = {},
    readonly requestId?: string,
  ) {
    super(message);
    this.name = "ApiResponseError";
  }
}

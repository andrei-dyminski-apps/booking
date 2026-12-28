import { toFormErrors } from "#shared/lib";
import { FileNotSentError } from "./send-file";

const UNEXPECTED = "The upload failed. Try again.";

/**
 * Why an upload failed, in the visitor's words. Never throws, unlike `toFormErrors`: its
 * tile has to say it failed whatever the error was, or it would go on "uploading" with
 * nothing left to stop. An error nobody expected is reported as an uncaught one is.
 */
export function uploadRefusal(error: unknown): string {
  if (error instanceof FileNotSentError) return error.message;

  try {
    return toFormErrors(error).message ?? UNEXPECTED;
  } catch (unexpected) {
    reportError(unexpected);

    return UNEXPECTED;
  }
}

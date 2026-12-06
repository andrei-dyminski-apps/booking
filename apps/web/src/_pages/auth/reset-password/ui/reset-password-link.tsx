"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useEventListener } from "@repo/ui/hooks/use-event-listener";
import { passwordResetTokenSchema } from "@repo/contracts";
import { FieldError } from "@repo/ui/components/field";
import { ApiResponseError, ApiUnreachableError, authApi } from "#shared/api";
import { ROUTES } from "#shared/config";
import { ButtonLink } from "#shared/ui";
import { ResetPasswordForm } from "./reset-password-form";

type LinkStatus = { token: string } | "checking" | "invalid" | "unavailable";

export const ResetPasswordLink = () => {
  const [status, setStatus] = useState<LinkStatus>("checking");
  const pending = useRef<AbortController | null>(null);

  const checkCurrentLink = useCallback(() => {
    pending.current?.abort();
    const abort = new AbortController();
    pending.current = abort;
    const fragment = window.location.hash;

    checkLink(fragment, abort.signal).then(
      (next) => {
        if (!abort.signal.aborted && window.location.hash === fragment)
          setStatus(next);
      },
      (error: unknown) => {
        // A drift from the contract belongs to the error boundary, which a rejection
        // outside a render never reaches.
        if (!abort.signal.aborted)
          setStatus(() => {
            throw error;
          });
      },
    );
  }, []);

  useEventListener("hashchange", () => {
    setStatus("checking");
    checkCurrentLink();
  });

  useEffect(() => {
    checkCurrentLink();
    return () => {
      pending.current?.abort();
    };
  }, [checkCurrentLink]);

  if (typeof status === "object")
    return <ResetPasswordForm key={status.token} token={status.token} />;
  if (status === "checking") return <p role="status">Checking reset link…</p>;

  return (
    <div className="grid gap-4">
      <FieldError>
        {status === "invalid"
          ? "This link is invalid or expired."
          : "The link could not be checked. Reload this page to try again."}
      </FieldError>
      {status === "invalid" && (
        <ButtonLink href={ROUTES.forgotPassword} variant="outline">
          Request a new link
        </ButtonLink>
      )}
    </div>
  );
};

async function checkLink(
  fragment: string,
  signal: AbortSignal,
): Promise<LinkStatus> {
  const parsed = passwordResetTokenSchema.safeParse({
    token: fragment.slice(1),
  });
  if (!parsed.success) return "invalid";

  try {
    const { valid } = await authApi.passwordResetStatus(
      parsed.data.token,
      signal,
    );
    return valid ? parsed.data : "invalid";
  } catch (error) {
    if (
      error instanceof ApiResponseError ||
      error instanceof ApiUnreachableError
    )
      return "unavailable";
    throw error;
  }
}

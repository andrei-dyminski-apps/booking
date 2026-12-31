"use client";

import { useActionState } from "react";
import { Button } from "@repo/ui/components/button";
import { FieldError } from "@repo/ui/components/field";
import { NO_FORM_ERRORS, type FormErrors } from "#shared/lib";
import { markAllReadAction } from "../api/mark-all-read-action";
import { MARK_ALL_READ_LABEL } from "../lib/notifications-heading";

/**
 * A form with no fields, so a plain `action` — and no confirmation: nothing is lost by it,
 * every notice stays in the feed and only stops being bold.
 *
 * With nothing unread it is disabled rather than gone, so the feed under it stays put when
 * the last notice is read and when the page takes its skeleton's place.
 */
export const MarkAllReadButton = ({ unread }: { unread: number }) => {
  const [errors, submit, pending] = useActionState<FormErrors, FormData>(
    markAllReadAction,
    NO_FORM_ERRORS,
  );

  return (
    <form action={submit} className="flex flex-col items-start gap-2">
      <Button
        type="submit"
        variant="outline"
        size="sm"
        loading={pending}
        disabled={pending || unread === 0}
      >
        {MARK_ALL_READ_LABEL}
      </Button>
      {errors.message !== null && <FieldError>{errors.message}</FieldError>}
    </form>
  );
};

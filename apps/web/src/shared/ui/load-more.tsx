"use client";

import { Button } from "@repo/ui/components/button";

export const LoadMore = ({
  label,
  failure,
  status,
  available,
  added,
  onLoad,
}: {
  label: string;
  failure: string;
  status: "idle" | "loading" | "error";
  available: boolean;
  added: number;
  onLoad: () => void;
}) => (
  <>
    {available && (
      <Button
        type="button"
        variant="outline"
        className="self-center"
        aria-disabled={status === "loading"}
        onClick={onLoad}
      >
        {status === "loading" ? "Loading…" : label}
      </Button>
    )}
    <p
      role="status"
      className={status === "error" ? "text-sm text-destructive" : "sr-only"}
    >
      {status === "error"
        ? failure
        : added > 0
          ? `Results added: ${String(added)}.`
          : ""}
    </p>
  </>
);

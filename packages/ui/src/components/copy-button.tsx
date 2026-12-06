"use client";

import { useState } from "react";
import { useClipboard } from "@reactuses/core/useClipboard";
import { useTimeoutFn } from "@reactuses/core/useTimeoutFn";
import { CheckIcon, CopyIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "#components/button";

function CopyButton({
  value,
  label = "Copy to clipboard",
}: {
  value: string;
  label?: string;
}) {
  const [result, setResult] = useState<{ value: string } | null>(null);
  const [, copyText] = useClipboard({ read: false });
  const [, resetLater, cancelReset] = useTimeoutFn(
    () => setResult(null),
    2_000,
    {
      immediate: false,
    },
  );
  const copied = result?.value === value;

  const copy = async () => {
    try {
      await copyText(value);
      setResult({ value });
      resetLater();
    } catch {
      cancelReset();
      setResult(null);
      toast.error("Could not copy to clipboard.");
    }
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="icon-lg"
        aria-label={label}
        title={copied ? "Copied" : label}
        onClick={() => void copy()}
      >
        {copied ? (
          <CheckIcon aria-hidden="true" className="text-primary" />
        ) : (
          <CopyIcon aria-hidden="true" />
        )}
      </Button>
      <span role="status" className="sr-only">
        {copied && "Copied to clipboard."}
      </span>
    </>
  );
}

export { CopyButton };

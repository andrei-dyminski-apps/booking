"use client";

import { CheckIcon, CopyIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "#components/button";
import { useClipboard } from "#hooks/use-clipboard";

function CopyButton({
  value,
  label = "Copy to clipboard",
}: {
  value: string;
  label?: string;
}) {
  const { copiedValue, copyText } = useClipboard(2_000);
  const copied = copiedValue === value;

  const copy = async () => {
    try {
      await copyText(value);
    } catch {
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

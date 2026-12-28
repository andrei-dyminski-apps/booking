import { RotateCwIcon, XIcon } from "lucide-react";
import { Button } from "@repo/ui/components/button";
import type { Upload } from "../model/use-listing-photos";

/** A file on its way, or one that did not get through and why. */
export const UploadTile = ({
  upload: { name, state, progress, refusal, retryable },
  onRetry,
  onDismiss,
}: {
  upload: Upload;
  onRetry: () => void;
  onDismiss: () => void;
}) => {
  const percent = Math.round(progress * 100);

  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex aspect-3/2 flex-col justify-center gap-2 overflow-hidden rounded-lg bg-muted p-3 text-xs">
        <span className="truncate font-medium" title={name}>
          {name}
        </span>
        {state === "failed" ? (
          <span role="alert" className="text-destructive">
            {refusal}
          </span>
        ) : (
          <>
            <span className="text-muted-foreground">
              {state === "waiting"
                ? "Waiting"
                : `Uploading ${String(percent)}%`}
            </span>
            <span
              role="progressbar"
              aria-label={`Uploading ${name}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              className="h-1.5 overflow-hidden rounded-full bg-background"
            >
              <span
                className="block h-full rounded-full bg-primary transition-[width]"
                style={{ width: `${String(percent)}%` }}
              />
            </span>
          </>
        )}
      </div>

      <div className="flex justify-end gap-1">
        {state === "failed" && retryable && (
          <Button variant="outline" size="sm" onClick={onRetry}>
            <RotateCwIcon />
            Try again
            <span className="sr-only"> with {name}</span>
          </Button>
        )}
        <Button variant="ghost" size="icon-sm" onClick={onDismiss}>
          <XIcon />
          <span className="sr-only">
            {state === "failed" ? "Dismiss" : "Cancel uploading"} {name}
          </span>
        </Button>
      </div>
    </div>
  );
};

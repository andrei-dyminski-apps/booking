import { useState, type DragEvent } from "react";
import { ImageUpIcon } from "lucide-react";
import { MAX_PHOTO_BYTES, PHOTO_CONTENT_TYPES } from "@repo/contracts";
import { cn } from "@repo/ui/lib/utils";

/**
 * Where files come in. It is a file input that takes several, with its label for the box —
 * pressing it, the keyboard and a phone's gallery all work by themselves — and dropping onto
 * the box is an addition for whoever has the files in a window beside this one.
 */
export const PhotoDrop = ({
  onFiles,
}: {
  onFiles: (files: File[]) => void;
}) => {
  const [over, setOver] = useState(false);

  const onDragOver = (event: DragEvent) => {
    // A photo of the list being dragged is not a file, and is not this box's business.
    if (!event.dataTransfer.types.includes("Files")) return;

    event.preventDefault();
    setOver(true);
  };

  return (
    <label
      onDragOver={onDragOver}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;

        event.preventDefault();
        setOver(false);
        onFiles([...event.dataTransfer.files]);
      }}
      className={cn(
        "flex cursor-pointer flex-col items-center gap-1 rounded-lg border border-dashed p-6 text-center transition-colors focus-within:ring-3 focus-within:ring-ring/50 hover:bg-muted",
        over && "border-primary bg-muted",
      )}
    >
      <ImageUpIcon aria-hidden className="size-6 text-muted-foreground" />
      <span className="font-medium">Add photos</span>
      <span className="text-muted-foreground">
        JPEG, PNG or WebP, up to {MAX_PHOTO_BYTES / 1024 / 1024} MB each
      </span>
      <input
        type="file"
        multiple
        accept={PHOTO_CONTENT_TYPES.join()}
        className="sr-only"
        onChange={({ currentTarget }) => {
          onFiles([...(currentTarget.files ?? [])]);
          // Or choosing the same file again would change nothing and say nothing.
          currentTarget.value = "";
        }}
      />
    </label>
  );
};

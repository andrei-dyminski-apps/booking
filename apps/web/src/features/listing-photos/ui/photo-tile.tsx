import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ImageOffIcon,
  Loader2Icon,
} from "lucide-react";
import type { ListingPhoto as Photo, PhotoFailure } from "@repo/contracts";
import { Badge } from "@repo/ui/components/badge";
import { Button } from "@repo/ui/components/button";
import { ListingPhoto } from "#entities/listing";
import { RemovePhotoButton } from "./remove-photo-button";

/**
 * A photo of the listing with what can be done to it. The buttons that move it are the
 * order's own controls, not a fallback for dragging: they are what a keyboard, a screen
 * reader and a finger have. At either end one of them has nowhere to go and stays in the
 * tab order all the same, or pressing it last would drop the focus.
 */
export const PhotoTile = ({
  photo,
  index,
  count,
  title,
  cover,
  onMove,
  onRemove,
}: {
  photo: Photo;
  index: number;
  count: number;
  title: string;
  cover: boolean;
  onMove: (to: number) => void;
  onRemove: () => Promise<string | null>;
}) => {
  const name = `photo ${String(index + 1)}`;

  return (
    <div className="flex h-full flex-col gap-2">
      <div className="relative aspect-3/2 overflow-hidden rounded-lg bg-muted">
        <PhotoState
          photo={photo}
          alt={`Photo ${String(index + 1)} of ${String(count)} of ${title}`}
        />
        {cover && <Badge className="absolute top-2 left-2">Cover</Badge>}
      </div>

      <div className="flex justify-end gap-1">
        <MoveButton
          label={`Move ${name} earlier`}
          disabled={index === 0}
          onClick={() => onMove(index - 1)}
        >
          <ArrowLeftIcon />
        </MoveButton>
        <MoveButton
          label={`Move ${name} later`}
          disabled={index === count - 1}
          onClick={() => onMove(index + 1)}
        >
          <ArrowRightIcon />
        </MoveButton>
        <RemovePhotoButton name={name} onRemove={onRemove} />
      </div>
    </div>
  );
};

const MoveButton = ({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) => (
  <Button
    variant="ghost"
    size="icon-sm"
    title={label}
    aria-disabled={disabled}
    className="aria-disabled:opacity-40"
    onClick={disabled ? undefined : onClick}
  >
    {children}
    <span className="sr-only">{label}</span>
  </Button>
);

const PhotoState = ({ photo, alt }: { photo: Photo; alt: string }) => {
  switch (photo.status) {
    case "READY":
      return (
        <ListingPhoto
          photo={photo}
          alt={alt}
          sizes="(min-width: 40rem) 11rem, calc(50vw - 2.5rem)"
          draggable={false}
        />
      );
    case "FAILED":
      return (
        <p className="flex size-full flex-col items-center justify-center gap-1 p-3 text-center text-xs text-destructive">
          <ImageOffIcon aria-hidden className="size-5" />
          {FAILURES[photo.failure]}
        </p>
      );
    case "PENDING":
    case "PROCESSING":
      return (
        <p className="flex size-full flex-col items-center justify-center gap-1 text-xs text-muted-foreground">
          <Loader2Icon aria-hidden className="size-5 animate-spin" />
          {photo.status === "PENDING" ? "Not uploaded yet" : "Preparing"}
        </p>
      );
  }
};

const FAILURES: Record<PhotoFailure, string> = {
  NOT_A_PICTURE: "This file is not a JPEG, PNG or WebP photo.",
  TOO_MANY_PIXELS:
    "This photo is too large to prepare. Save it at 25 megapixels or fewer, not interlaced.",
  UPLOAD_MISSING: "The file did not arrive. Upload it again.",
  PROCESSING_FAILED: "We could not prepare this photo. Upload it again.",
};

import { photoPath, type ReadyPhoto } from "@repo/contracts";
import { cn } from "@repo/ui/lib/utils";
import { photoSrcSet } from "../lib/photo-sources";

/**
 * One photo of a listing, filling the box it is put into. The box is the caller's and is
 * reserved before anything loads; until then the few pixels of the placeholder are drawn
 * behind, which the page already holds.
 *
 * `sizes` is how wide the box is drawn, screen by screen — what the browser picks one of
 * the widths by. `priority` is for the one picture a screen opens on, `preload` for one
 * about to be turned to; every other waits until it is scrolled to. Not `next/image`: the
 * widths are made already, once, by the API.
 */
export const ListingPhoto = ({
  photo,
  alt,
  sizes,
  priority = false,
  preload = false,
  fit = "cover",
  draggable,
  className,
}: {
  photo: ReadyPhoto;
  alt: string;
  sizes: string;
  priority?: boolean;
  preload?: boolean;
  /** `contain` shows the whole of it in a box of another shape, and never larger than it is. */
  fit?: "cover" | "contain";
  /** `false` where the box itself is dragged: a picture dragged by itself carries its file. */
  draggable?: boolean;
  className?: string;
}) => (
  <picture className="contents">
    <source
      type="image/avif"
      srcSet={photoSrcSet(photo, "avif")}
      sizes={sizes}
    />
    <source
      type="image/webp"
      srcSet={photoSrcSet(photo, "webp")}
      sizes={sizes}
    />
    <img
      alt={alt}
      width={photo.width}
      height={photo.height}
      // Before `src`, which starts the download as soon as it is set.
      loading={priority || preload ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
      draggable={draggable}
      src={photoPath(photo.id, "960.webp")}
      style={
        fit === "cover"
          ? { backgroundImage: `url(${photo.placeholder})` }
          : { maxWidth: photo.width, maxHeight: photo.height }
      }
      className={cn(
        "size-full bg-cover bg-center",
        fit === "cover" ? "object-cover" : "object-contain",
        className,
      )}
    />
  </picture>
);

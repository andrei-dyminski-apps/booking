"use client";

import { useState } from "react";
import { ImagesIcon } from "lucide-react";
import type { ReadyPhoto } from "@repo/contracts";
import { Button } from "@repo/ui/components/button";
import { Dialog } from "@repo/ui/components/dialog";
import { cn } from "@repo/ui/lib/utils";
import {
  DENSE_PHONE_SIZES,
  ListingPhoto,
  PHONE_COVER_SIZES,
} from "#entities/listing";
import { photoAlt } from "../lib/photo-alt";
import type { PhotoCarousel } from "./photo-carousel";
import { PhotoViewer } from "./photo-viewer";

/** The cover and four beside it: what a wide screen shows before the dialog. */
const SHOWN = 5;

/**
 * The listing's photos. On a phone they are one row, swiped a photo at a time; from `md`
 * the cover stands beside up to four more, and the rest are in the dialog any of them
 * opens. One list for both: the photos a wide screen leaves out are not drawn, and a photo
 * that is not drawn is never downloaded, since all but the cover load lazily.
 */
export const ListingGallery = ({
  title,
  photos,
}: {
  title: string;
  photos: readonly ReadyPhoto[];
}) => {
  const [open, setOpen] = useState(false);
  // Which photo the viewer opens on; kept until the dialog has faded out.
  const [start, setStart] = useState<number | null>(null);
  const [carousel, setCarousel] = useState<typeof PhotoCarousel | null>(null);
  const count = photos.length;

  // The carousel's script loads once the photos are reached for: the row and the grid need
  // none. Not `next/dynamic`, which would throw a failed load at the page and never try it
  // again; here the viewer does without, and the next reach asks once more.
  const loadCarousel = () => {
    if (carousel !== null) return;

    import("./photo-carousel").then(
      (module) => setCarousel(() => module.PhotoCarousel),
      () => undefined,
    );
  };

  const show = (index: number) => {
    loadCarousel();
    setStart(index);
    setOpen(true);
  };

  return (
    <section
      aria-label="Photos"
      onPointerEnter={loadCarousel}
      onFocus={loadCarousel}
      className="relative"
    >
      <ul
        role="list"
        className={cn(
          "flex snap-x snap-mandatory gap-2 overflow-x-auto rounded-xl md:grid md:aspect-2/1 md:max-h-128 md:w-full md:grid-cols-4 md:grid-rows-2 md:overflow-hidden",
          count === 1 && "md:aspect-3/2",
        )}
      >
        {photos.map((each, index) => {
          const cell = CELLS[Math.min(count, SHOWN)]?.[index] ?? QUARTER;

          return (
            <li
              key={each.id}
              className={cn(
                "aspect-3/2 shrink-0 snap-center overflow-hidden bg-muted md:aspect-auto md:min-h-0",
                count === 1 ? "w-full" : "w-[88%] md:w-auto",
                index >= SHOWN && "md:hidden",
                cell.className,
              )}
            >
              <button
                type="button"
                onClick={() => show(index)}
                className="block size-full cursor-pointer outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset"
              >
                <ListingPhoto
                  photo={each}
                  alt={photoAlt(index, count, title)}
                  sizes={cell.sizes}
                  priority={index === 0}
                />
              </button>
            </li>
          );
        })}
      </ul>

      {count > SHOWN && (
        <Button
          variant="secondary"
          size="sm"
          className="absolute right-3 bottom-3 max-md:hidden"
          onClick={() => show(0)}
        >
          <ImagesIcon />
          All {count} photos
        </Button>
      )}

      <Dialog
        open={open}
        onOpenChange={setOpen}
        onOpenChangeComplete={(opened) => {
          if (!opened) setStart(null);
        }}
      >
        {start !== null && (
          <PhotoViewer
            key={start}
            title={title}
            photos={photos}
            start={start}
            carousel={carousel}
          />
        )}
      </Dialog>
    </section>
  );
};

/**
 * What a photo takes of the four by two, and how wide that makes it: a share of the
 * content's width, on a phone most of the row. The two are one value because a cell that
 * grew without its `sizes` would stretch a file too small for it.
 */
type Cell = { className: string; sizes: string };

const WHOLE: Cell = {
  className: "md:col-span-4 md:row-span-2",
  sizes: `(min-width: 80rem) calc(100vw - 19rem), (min-width: 48rem) calc(100vw - 3rem), ${PHONE_COVER_SIZES}`,
};
/** A photo of the row a phone swipes: the 88% of its `w-[88%]`. */
const ROW_SIZES = `${DENSE_PHONE_SIZES}, calc((100vw - 2rem) * 0.88)`;
const HALF_SIZES = `(min-width: 80rem) calc((100vw - 19rem) / 2), (min-width: 48rem) calc((100vw - 3rem) / 2), ${ROW_SIZES}`;
const HALF: Cell = {
  className: "md:col-span-2 md:row-span-2",
  sizes: HALF_SIZES,
};
const HALF_ROW: Cell = { className: "md:col-span-2", sizes: HALF_SIZES };
const QUARTER: Cell = {
  className: "",
  sizes: `(min-width: 80rem) calc((100vw - 19rem) / 4), (min-width: 48rem) calc((100vw - 3rem) / 4), ${ROW_SIZES}`,
};

/** The cell of each photo, by how many there are to place. */
const CELLS: Record<number, readonly Cell[]> = {
  1: [WHOLE],
  2: [HALF, HALF],
  3: [HALF, HALF_ROW, HALF_ROW],
  4: [HALF, HALF_ROW, QUARTER, QUARTER],
  5: [HALF, QUARTER, QUARTER, QUARTER, QUARTER],
};

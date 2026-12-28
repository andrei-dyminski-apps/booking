"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { ChevronLeftIcon, ChevronRightIcon, ImagesIcon } from "lucide-react";
import type { ReadyPhoto } from "@repo/contracts";
import { Button } from "@repo/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@repo/ui/components/dialog";
import { cn } from "@repo/ui/lib/utils";
import { ListingPhoto } from "#entities/listing";
import { photoAlt } from "../lib/photo-alt";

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
  const [current, setCurrent] = useState(0);
  const count = photos.length;
  const photo = photos[current];

  const show = (index: number) => {
    setCurrent(index);
    setOpen(true);
  };

  return (
    <section aria-label="Photos" className="relative">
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

      <Dialog open={open} onOpenChange={setOpen}>
        {photo !== undefined && (
          <PhotoViewer
            title={title}
            photo={photo}
            index={current}
            count={count}
            onTurn={setCurrent}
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
  sizes:
    "(min-width: 80rem) calc(100vw - 19rem), (min-width: 48rem) calc(100vw - 3rem), calc(100vw - 2rem)",
};
const HALF_SIZES =
  "(min-width: 80rem) calc((100vw - 19rem) / 2), (min-width: 48rem) calc((100vw - 3rem) / 2), 88vw";
const HALF: Cell = {
  className: "md:col-span-2 md:row-span-2",
  sizes: HALF_SIZES,
};
const HALF_ROW: Cell = { className: "md:col-span-2", sizes: HALF_SIZES };
const QUARTER: Cell = {
  className: "",
  sizes:
    "(min-width: 80rem) calc((100vw - 19rem) / 4), (min-width: 48rem) calc((100vw - 3rem) / 4), 88vw",
};

/** The cell of each photo, by how many there are to place. */
const CELLS: Record<number, readonly Cell[]> = {
  1: [WHOLE],
  2: [HALF, HALF],
  3: [HALF, HALF_ROW, HALF_ROW],
  4: [HALF, HALF_ROW, QUARTER, QUARTER],
  5: [HALF, QUARTER, QUARTER, QUARTER, QUARTER],
};

/**
 * One photo at a time, whole. The arrow keys turn it from anywhere in the dialog, as the
 * two buttons do, and it goes round at either end, so neither button is ever dead under
 * the finger pressing it. Escape and the focus are the dialog's own.
 */
const PhotoViewer = ({
  title,
  photo,
  index,
  count,
  onTurn,
}: {
  title: string;
  photo: ReadyPhoto;
  index: number;
  count: number;
  onTurn: (index: number) => void;
}) => {
  const next = useRef<HTMLButtonElement>(null);

  const turn = (by: number) => onTurn((index + by + count) % count);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowRight") turn(1);
    else if (event.key === "ArrowLeft") turn(-1);
    else return;

    event.preventDefault();
  };

  return (
    <DialogContent
      onKeyDown={onKeyDown}
      initialFocus={count > 1 ? next : undefined}
      className="max-h-[calc(100dvh-2rem)] sm:max-w-5xl"
    >
      <DialogTitle className="pe-8">{title}</DialogTitle>

      <div className="h-[min(70dvh,44rem)] min-h-0">
        {/* A new element per photo: the previous one must not stay while the next loads. */}
        <ListingPhoto
          key={photo.id}
          photo={photo}
          alt={photoAlt(index, count, title)}
          sizes="(min-width: 66rem) 62rem, calc(100vw - 4rem)"
          priority
          fit="contain"
        />
      </div>

      <div className="flex items-center justify-between gap-3">
        <Button
          variant="outline"
          onClick={() => turn(-1)}
          className={cn(count === 1 && "invisible")}
        >
          <ChevronLeftIcon />
          Previous
        </Button>
        <DialogDescription aria-live="polite">
          Photo {index + 1} of {count}
        </DialogDescription>
        <Button
          ref={next}
          variant="outline"
          onClick={() => turn(1)}
          className={cn(count === 1 && "invisible")}
        >
          Next
          <ChevronRightIcon />
        </Button>
      </div>
    </DialogContent>
  );
};

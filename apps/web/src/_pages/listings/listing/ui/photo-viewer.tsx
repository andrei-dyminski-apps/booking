"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import type { ReadyPhoto } from "@repo/contracts";
import { Button } from "@repo/ui/components/button";
import type { CarouselApi } from "@repo/ui/components/carousel";
import {
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@repo/ui/components/dialog";
import { useMediaQuery } from "@repo/ui/hooks/use-media-query";
import { cn } from "@repo/ui/lib/utils";
import { ListingPhoto } from "#entities/listing";
import { photoAlt } from "../lib/photo-alt";
import type { PhotoCarousel } from "./photo-carousel";

/**
 * The photos one at a time, each whole, from the one that was opened, over the entire screen
 * and dark in either theme, so nothing beside a photo is brighter than it. They are turned by a
 * swipe, by the two buttons and by the arrow keys from anywhere in the dialog, and go round
 * at either end, so neither button is ever dead under the finger pressing it. Escape and
 * the focus are the dialog's own.
 *
 * The swipe comes with the carousel, which is loaded apart. Until it is here, or for good
 * when it could not be loaded, the photo stands alone and the buttons and the keys turn it.
 */
export const PhotoViewer = ({
  title,
  photos,
  start,
  carousel: LoadedCarousel,
}: {
  title: string;
  photos: readonly ReadyPhoto[];
  start: number;
  carousel: typeof PhotoCarousel | null;
}) => {
  const next = useRef<HTMLButtonElement>(null);
  const [api, setApi] = useState<CarouselApi>();
  const [current, setCurrent] = useState(start);
  const still = useMediaQuery("(prefers-reduced-motion: reduce)");
  const count = photos.length;
  const photo = photos[current];

  useEffect(() => {
    if (api === undefined) return;

    const onSelect = () => setCurrent(api.selectedScrollSnap());

    api.on("select", onSelect);

    return () => {
      api.off("select", onSelect);
    };
  }, [api]);

  const turn = (by: 1 | -1) => {
    if (api === undefined) setCurrent((current + by + count) % count);
    else if (by === 1) api.scrollNext(still);
    else api.scrollPrev(still);
  };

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
      className="dark inset-0 h-dvh max-w-none translate-none grid-rows-[auto_minmax(0,1fr)_auto] gap-0 rounded-none bg-background p-0 ring-0 sm:max-w-none"
    >
      <DialogTitle className="p-4 pe-12">{title}</DialogTitle>

      {LoadedCarousel !== null ? (
        <LoadedCarousel
          title={title}
          photos={photos}
          current={current}
          setApi={setApi}
        />
      ) : (
        photo !== undefined && (
          <div className="flex min-w-0 items-center justify-center">
            {/* A new element per photo: the previous one must not stay while the next loads. */}
            <ListingPhoto
              key={photo.id}
              photo={photo}
              alt={photoAlt(current, count, title)}
              sizes="100vw"
              priority
              fit="contain"
            />
          </div>
        )
      )}

      <div className="flex items-center justify-between gap-3 p-4 sm:justify-center sm:gap-6">
        <Button
          variant="outline"
          onClick={() => turn(-1)}
          className={cn(count === 1 && "invisible")}
        >
          <ChevronLeftIcon />
          Previous
        </Button>
        <DialogDescription aria-live="polite">
          Photo {current + 1} of {count}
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

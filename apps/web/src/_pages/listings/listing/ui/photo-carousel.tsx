"use client";

import { useState, useSyncExternalStore } from "react";
import type { ReadyPhoto } from "@repo/contracts";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  type CarouselApi,
} from "@repo/ui/components/carousel";
import { cn } from "@repo/ui/lib/utils";
import { ListingPhoto } from "#entities/listing";
import { photoAlt } from "../lib/photo-alt";

const isZoomed = () => (window.visualViewport?.scale ?? 1) > 1;

const subscribeToZoom = (onChange: () => void) => {
  window.visualViewport?.addEventListener("resize", onChange);

  return () => window.visualViewport?.removeEventListener("resize", onChange);
};

/**
 * The photos of the viewer side by side, turned by a swipe and going round at either end.
 * While the page is pinched in, one finger moves across the photo instead of turning it.
 */
export const PhotoCarousel = ({
  title,
  photos,
  current,
  setApi,
}: {
  title: string;
  photos: readonly ReadyPhoto[];
  current: number;
  setApi: (api: CarouselApi) => void;
}) => {
  // Fixed at the photo shown when it loaded: Embla starts over whenever its options change.
  const [start] = useState(current);
  const zoomed = useSyncExternalStore(subscribeToZoom, isZoomed, () => false);
  const count = photos.length;

  return (
    <Carousel
      aria-label="Photos"
      opts={{
        loop: true,
        startIndex: start,
        active: count > 1,
        watchDrag: () => !isZoomed(),
      }}
      setApi={setApi}
      className="grid min-w-0 grid-cols-1 grid-rows-1"
    >
      <CarouselContent
        className={cn(
          "h-full",
          zoomed ? "touch-auto" : "touch-pan-y touch-pinch-zoom",
        )}
      >
        {photos.map((photo, index) => {
          const away = Math.abs(index - current);

          return (
            <CarouselItem
              key={photo.id}
              aria-hidden={index !== current}
              className="flex items-center justify-center"
            >
              <ListingPhoto
                photo={photo}
                alt={photoAlt(index, count, title)}
                sizes="100vw"
                priority={index === current}
                // The two beside it, round the ends too: ready before they are turned to.
                preload={away === 1 || away === count - 1}
                fit="contain"
                draggable={false}
              />
            </CarouselItem>
          );
        })}
      </CarouselContent>
    </Carousel>
  );
};

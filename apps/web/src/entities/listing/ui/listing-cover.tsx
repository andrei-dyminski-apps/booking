import { HouseIcon } from "lucide-react";
import type { ReadyPhoto } from "@repo/contracts";
import { ListingPhoto } from "./listing-photo";

/** How a card shows its cover: how wide the card is, and whether the screen opens on it. */
export type CoverProps = { sizes: string; priority?: boolean };

/**
 * The top of a listing's card: its cover at 3:2, or a drawn mark in the same box, so the
 * cards of a row stay level. The picture has no `alt` of its own — the title under it
 * names the card.
 */
export const ListingCover = ({
  photo,
  sizes,
  priority,
}: CoverProps & { photo: ReadyPhoto | null }) => (
  <div className="aspect-3/2 overflow-hidden bg-muted">
    {photo === null ? (
      <span
        aria-hidden
        className="grid size-full place-items-center text-muted-foreground/50"
      >
        <HouseIcon className="size-12" strokeWidth={1} />
      </span>
    ) : (
      <ListingPhoto photo={photo} alt="" sizes={sizes} priority={priority} />
    )}
  </div>
);

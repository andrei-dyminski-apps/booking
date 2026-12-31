import { StayParty } from "@repo/contracts";
import { Skeleton } from "@repo/ui/components/skeleton";
import {
  ButtonSkeleton,
  FilterToolbarSkeleton,
  PageHeadingSkeleton,
} from "#shared/ui";
import { ADMIN_SCOPE, SCOPE } from "../lib/bookings-scope";
import { SIDE_LABELS } from "../lib/bookings-search";

/**
 * The wait `app/bookings/loading.tsx` draws: this read is personal, so it is never cached.
 *
 * A `loading.tsx` is not told the address, so of a user's two sides it draws the guest's,
 * the one `/bookings` opens on. An admin's list is called something else and has no tabs:
 * both tops are written, and the role the shell puts on `<main>` picks one.
 */
export const BookingsSkeleton = () => (
  <div className="flex flex-col gap-6">
    <div className="contents in-data-[viewer=ADMIN]:hidden">
      <PageHeadingSkeleton
        title={SCOPE[StayParty.GUEST].title}
        description={SCOPE[StayParty.GUEST].lead}
      />
      <div className="flex gap-2">
        {[StayParty.GUEST, StayParty.HOST].map((side) => (
          <ButtonSkeleton key={side} size="sm">
            {SIDE_LABELS[side]}
          </ButtonSkeleton>
        ))}
      </div>
    </div>
    <div className="hidden in-data-[viewer=ADMIN]:contents">
      <PageHeadingSkeleton
        title={ADMIN_SCOPE.title}
        description={ADMIN_SCOPE.lead}
      />
    </div>

    <FilterToolbarSkeleton />

    {/* A card is its header and the footer of its controls, which every stay has. */}
    <div className="grid gap-4 lg:grid-cols-2">
      {[0, 1, 2, 3].map((index) => (
        <Skeleton key={index} className="h-44 w-full rounded-xl" />
      ))}
    </div>
  </div>
);

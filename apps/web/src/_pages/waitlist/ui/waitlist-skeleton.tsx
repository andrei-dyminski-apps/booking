import { StayParty } from "@repo/contracts";
import { Skeleton } from "@repo/ui/components/skeleton";
import { ButtonSkeleton, PageHeadingSkeleton } from "#shared/ui";
import { ADMIN_SCOPE, SCOPE } from "../lib/waitlist-scope";
import { SIDE_LABELS } from "../lib/waitlist-search";

/**
 * The wait `app/waitlist/loading.tsx` draws: both reads are personal, so never cached. Whose
 * list it is drawn for is settled the way the stays' skeleton settles it.
 */
export const WaitlistSkeleton = () => (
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
      {/* The ordering, which a guest's own list does not have. */}
      <Skeleton className="h-7 w-32 rounded-lg" />
    </div>

    <div className="grid gap-4 lg:grid-cols-2">
      {[0, 1, 2, 3].map((index) => (
        <Skeleton key={index} className="h-20 w-full rounded-xl" />
      ))}
    </div>
  </div>
);

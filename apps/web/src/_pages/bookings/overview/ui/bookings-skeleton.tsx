import { StayParty } from "@repo/contracts";
import { Skeleton } from "@repo/ui/components/skeleton";
import {
  ButtonSkeleton,
  FilterToolbarSkeleton,
  PageHeadingSkeleton,
  SkeletonByParam,
} from "#shared/ui";
import { ADMIN_SCOPE, SCOPE } from "../lib/bookings-scope";
import { SIDE_LABELS } from "../lib/bookings-search";

/**
 * The wait `app/bookings/loading.tsx` draws: this read is personal, so it is never cached.
 *
 * A `loading.tsx` is told neither the address nor who is asking. The side is read off the
 * address by `SkeletonByParam`. An admin's list is called something else and has no tabs:
 * its top is written beside the user's, and the role the shell puts on `<main>` picks one.
 */
export const BookingsSkeleton = () => (
  <div className="flex flex-col gap-6">
    <div className="contents in-data-[viewer=ADMIN]:hidden">
      <SkeletonByParam
        name="side"
        cases={{ [StayParty.HOST]: <SideTop side={StayParty.HOST} /> }}
      >
        <SideTop side={StayParty.GUEST} />
      </SkeletonByParam>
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

const SideTop = ({ side }: { side: StayParty }) => (
  <>
    <PageHeadingSkeleton
      title={SCOPE[side].title}
      description={SCOPE[side].lead}
    />
    <div className="flex gap-2">
      {[StayParty.GUEST, StayParty.HOST].map((tab) => (
        <ButtonSkeleton key={tab} size="sm">
          {SIDE_LABELS[tab]}
        </ButtonSkeleton>
      ))}
    </div>
  </>
);

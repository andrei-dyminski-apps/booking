import { Skeleton } from "@repo/ui/components/skeleton";
import { FilterToolbarSkeleton, PageHeadingSkeleton } from "#shared/ui";
import { USERS_HEADING } from "../lib/users-heading";

/** The wait `app/admin/users/loading.tsx` draws — the read is `no-store`. */
export const UsersSkeleton = () => (
  <div className="flex flex-col gap-6">
    <PageHeadingSkeleton {...USERS_HEADING} />

    <FilterToolbarSkeleton />

    <div className="grid gap-4 lg:grid-cols-2">
      {[0, 1, 2, 3].map((index) => (
        <Skeleton key={index} className="h-32 w-full rounded-xl" />
      ))}
    </div>
  </div>
);

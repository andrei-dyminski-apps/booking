import { Skeleton } from "@repo/ui/components/skeleton";
import { ButtonSkeleton, PageHeadingSkeleton } from "#shared/ui";
import {
  MARK_ALL_READ_LABEL,
  NOTIFICATIONS_HEADING,
} from "../lib/notifications-heading";

/** The wait `app/notifications/loading.tsx` draws — the read is `no-store`. */
export const NotificationsSkeleton = () => (
  <div className="flex flex-col gap-6">
    <PageHeadingSkeleton {...NOTIFICATIONS_HEADING} />

    <div className="flex">
      <ButtonSkeleton size="sm">{MARK_ALL_READ_LABEL}</ButtonSkeleton>
    </div>

    <div className="flex flex-col gap-2">
      {Array.from({ length: 6 }, (_, index) => (
        <Skeleton key={index} className="h-16 w-full rounded-lg" />
      ))}
    </div>
  </div>
);

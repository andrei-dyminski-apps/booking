import { Skeleton } from "@repo/ui/components/skeleton";
import { PageHeadingSkeleton } from "#shared/ui";
import { MESSAGES_HEADING } from "../lib/messages-heading";

/** The wait `app/messages/loading.tsx` draws: this read is personal, so it is never cached. */
export const ConversationsSkeleton = () => (
  <div className="flex flex-col gap-6">
    <PageHeadingSkeleton {...MESSAGES_HEADING} />

    <div className="grid gap-3 lg:grid-cols-2">
      {[0, 1, 2, 3].map((index) => (
        <Skeleton key={index} className="h-32 w-full rounded-xl" />
      ))}
    </div>
  </div>
);

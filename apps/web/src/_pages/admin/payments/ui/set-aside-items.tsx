import { CircleCheckIcon } from "lucide-react";
import { RefundFailureStatus } from "@repo/contracts";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@repo/ui/components/empty";
import type { SetAsideFilterKey, SetAsideList } from "#shared/config";
import { NoMatchesNotice } from "#shared/ui";
import type { SetAsidePage } from "../api/read-set-aside";
import type { ActiveFilter, SetAsideView } from "../lib/payments-search";
import { FailedEventCard } from "./failed-event-card";
import { NoLongerWaitingNotice } from "./no-longer-waiting-notice";
import { RefundFailureCard } from "./refund-failure-card";
import { StuckStayCard } from "./stuck-stay-card";

export const SetAsideItems = ({
  result,
  view,
  filters,
  zone,
}: {
  result: SetAsidePage;
  view: SetAsideView;
  filters: ActiveFilter[];
  /** The reader's zone, which the cards state their moments in (`readerTimeZone`). */
  zone: string;
}) => {
  if (result.page.items.length === 0) {
    if (filters.length === 0) {
      return (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CircleCheckIcon />
            </EmptyMedia>
            <EmptyTitle>Nothing here</EmptyTitle>
            <EmptyDescription>{emptyDescription(view)}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      );
    }

    const [only, ...others] = filters;

    return others.length === 0 && only?.key === namedRowKey(view.list) ? (
      <NoLongerWaitingNotice view={view} />
    ) : (
      <NoMatchesNotice />
    );
  }

  switch (result.list) {
    case "events":
      return (
        <ul role="list" className="grid gap-4 *:grid lg:grid-cols-2">
          {result.page.items.map((event) => (
            <li key={event.id}>
              <FailedEventCard event={event} readerTimeZone={zone} />
            </li>
          ))}
        </ul>
      );
    case "bounced":
      return (
        <ul role="list" className="grid gap-4 *:grid lg:grid-cols-2">
          {result.page.items.map((failure) => (
            <li key={failure.refundId}>
              <RefundFailureCard failure={failure} readerTimeZone={zone} />
            </li>
          ))}
        </ul>
      );
    case "stuck-refunds":
    case "stuck-payouts":
      return (
        <ul role="list" className="grid gap-4 *:grid lg:grid-cols-2">
          {result.page.items.map((stuck) => (
            <li key={stuck.booking.id}>
              <StuckStayCard stuck={stuck} readerTimeZone={zone} />
            </li>
          ))}
        </ul>
      );
  }
};

/** What an empty list says — good news for every one of them but the resolved record. */
function emptyDescription(view: SetAsideView): string {
  switch (view.list) {
    case "events":
      return "No payment event is waiting for a person.";
    case "bounced":
      return view.query.status === RefundFailureStatus.RESOLVED
        ? "No bounced refund has been resolved yet."
        : "No bounced refund is waiting for a person.";
    case "stuck-refunds":
      return "No owed refund is stuck.";
    case "stuck-payouts":
      return "No host payout is stuck.";
  }
}

/** The filter an admin notice opens its tab with: the id of the one row it is about. */
function namedRowKey(list: SetAsideList): SetAsideFilterKey {
  switch (list) {
    case "events":
      return "eventId";
    case "bounced":
      return "refundId";
    case "stuck-refunds":
    case "stuck-payouts":
      return "bookingId";
  }
}

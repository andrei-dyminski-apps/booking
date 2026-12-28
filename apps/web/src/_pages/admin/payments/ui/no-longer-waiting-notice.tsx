import { CircleCheckIcon } from "lucide-react";
import { RefundFailureStatus } from "@repo/contracts";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@repo/ui/components/empty";
import { ROUTES, setAsideHref } from "#shared/config";
import { ButtonLink } from "#shared/ui";
import type { SetAsideView } from "../lib/payments-search";

/**
 * The one row a notice named, gone from the tab the notice opens filtered down to it —
 * somebody dealt with it between the notice and the click. Said as that rather than as a
 * search that found nothing, with where the row is now. Worded as an "if": the same address
 * is reached by an id typed into the box, which may name no row at all.
 */
export const NoLongerWaitingNotice = ({ view }: { view: SetAsideView }) => {
  const { title, description, link } = noLongerWaiting(view);

  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <CircleCheckIcon />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {link !== null && (
        <EmptyContent>
          <ButtonLink href={link.href} variant="outline" size="sm">
            {link.label}
          </ButtonLink>
        </EmptyContent>
      )}
    </Empty>
  );
};

function noLongerWaiting(view: SetAsideView): {
  title: string;
  description: string;
  link: { href: string; label: string } | null;
} {
  switch (view.list) {
    case "events":
      return {
        title: "This event is no longer set aside",
        description:
          "If a notice named it, it was retried since and has gone through or is back with the worker — a run that fails again sets it aside here once more.",
        link: null,
      };
    case "bounced": {
      const { refundId, status } = view.query;

      return status === RefundFailureStatus.OPEN
        ? {
            title: "This refund is not open",
            description:
              "If a notice named it, it was resolved since, and the resolved ones keep how the money went back.",
            link: {
              href: setAsideHref("bounced", {
                refundId,
                status: RefundFailureStatus.RESOLVED,
              }),
              label: "Look among the resolved",
            },
          }
        : {
            title: "This refund is not resolved",
            description:
              "If a notice named it, it is still waiting for a person among the open ones.",
            link: {
              href: setAsideHref("bounced", { refundId }),
              label: "Look among the open",
            },
          };
    }
    case "stuck-refunds":
    case "stuck-payouts": {
      const { bookingId } = view.query;

      return {
        title:
          view.list === "stuck-refunds"
            ? "This stay's refund is no longer stuck"
            : "This stay's payout is no longer stuck",
        description:
          "If a notice named it, it has left the list since — retried and sent or on its way, or nothing is owed any more. The stay shows where its money stands.",
        link:
          bookingId === undefined
            ? null
            : { href: ROUTES.booking(bookingId), label: "Open the stay" },
      };
    }
  }
}

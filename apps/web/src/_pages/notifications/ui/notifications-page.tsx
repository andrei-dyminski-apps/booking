import { notificationQuerySchema } from "@repo/contracts";
import { notificationsApi, requireUser } from "#shared/api";
import { ROUTES } from "#shared/config";
import { readerTimeZone, singleParam } from "#shared/lib";
import {
  ButtonLink,
  LiveRefresh,
  PageHeading,
  StalePageNotice,
} from "#shared/ui";
import { readNotifications } from "../api/read-notifications";
import { MarkAllReadButton } from "./mark-all-read-button";
import { NotificationFeed } from "./notification-feed";

const PAGE_SIZE = 20;

/**
 * Every notification of the account, newest first — the whole of what the bell shows the
 * top of. The only parameter is the cursor: the feed has one ordering and no filters, so
 * there is no canonical address to redirect to.
 */
export const NotificationsPage = async ({
  searchParams,
}: PageProps<"/notifications">) => {
  const viewer = await requireUser(ROUTES.notifications);

  const query = notificationQuerySchema.parse({
    limit: PAGE_SIZE,
    cursor: singleParam((await searchParams).cursor),
  });
  const { cursor } = query;
  // The count of the whole feed rather than of this page: the unread ones are often the
  // older ones, a page or more below the notices the bell already marked.
  const [page, { unread }, zone] = await Promise.all([
    readNotifications(query),
    notificationsApi.unreadCount(),
    readerTimeZone(),
  ]);
  const first = ROUTES.notifications;

  return (
    <div className="flex flex-col gap-6">
      <PageHeading
        title="Notifications"
        description="Booking requests, cancellations and reviews that concern you."
      />

      <LiveRefresh
        on={
          cursor === undefined
            ? ["notification.created", "notifications.read"]
            : ["notifications.read"]
        }
      />

      {page === null ? (
        <StalePageNotice firstPageHref={first} />
      ) : page.items.length === 0 && cursor === undefined ? (
        <p className="text-muted-foreground">
          Nothing yet. When somebody books one of your listings, cancels a stay
          or reviews you, it appears here.
        </p>
      ) : (
        <>
          {unread > 0 && <MarkAllReadButton />}

          <NotificationFeed
            page={page}
            query={query}
            viewerId={viewer.id}
            zone={zone}
            unread={unread}
          />
          {cursor !== undefined && (
            <ButtonLink href={first} variant="ghost" className="self-center">
              Back to the first page
            </ButtonLink>
          )}
        </>
      )}
    </div>
  );
};

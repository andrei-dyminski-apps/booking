"use client";

import {
  notificationPageSchema,
  type Notification,
  type NotificationPage,
  type NotificationQuery,
} from "@repo/contracts";
import { Card, CardContent } from "@repo/ui/components/card";
import { NotificationItem } from "#entities/notification";
import { notificationsApi } from "#shared/api";
import { useCursorFeed, useServerEvents } from "#shared/lib";
import { LoadMore } from "#shared/ui";

// The request from a notification can complete after its link has opened the stay.
const recentlyRead = new Map<string, string>();
const RECENTLY_READ_LIMIT = 100;

function rememberRead(id: string, at: string): void {
  recentlyRead.set(id, at);
  if (recentlyRead.size > RECENTLY_READ_LIMIT) {
    const oldest = recentlyRead.keys().next().value;
    if (oldest !== undefined) recentlyRead.delete(oldest);
  }
}

export const NotificationFeed = ({
  page,
  query,
  viewerId,
  zone,
  unread,
}: {
  page: NotificationPage;
  query: NotificationQuery;
  viewerId: string;
  zone: string;
  unread: number;
}) => {
  const feed = useCursorFeed({
    key: JSON.stringify(["notifications", viewerId, query.cursor]),
    first: page,
    read: (cursor, signal) =>
      notificationsApi.page(
        { ...query, cursor },
        { cache: "no-store" },
        signal,
      ),
    parse: (snapshot) => notificationPageSchema.safeParse(snapshot).data,
  });

  const markRead = (id: string | null, at: string) => {
    if (id !== null) rememberRead(id, at);
    feed.changeLoadedItems((items) =>
      items.map((item) =>
        item.readAt === null &&
        (id === null ? item.createdAt <= at : item.id === id)
          ? { ...item, readAt: at }
          : item,
      ),
    );
  };

  useServerEvents((event) => {
    if (
      event.type === "notifications.read" &&
      event.notificationId !== undefined &&
      event.readAt !== undefined
    ) {
      markRead(event.notificationId, event.readAt);
    }
  });

  const displayed = (item: Notification): Notification => {
    const readAt =
      item.readAt ??
      recentlyRead.get(item.id) ??
      (unread === 0 ? item.createdAt : null);
    return readAt === item.readAt ? item : { ...item, readAt };
  };

  return (
    <>
      <Card size="sm" className="py-1">
        <CardContent className="px-1">
          <ul role="list" className="flex flex-col divide-y divide-border">
            {feed.items.map((item) => (
              <li key={item.id}>
                <NotificationItem
                  notification={displayed(item)}
                  readerTimeZone={zone}
                  onRead={() => markRead(item.id, new Date().toISOString())}
                />
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      <LoadMore
        label="Show more notifications"
        failure="More notifications could not be loaded. Try again."
        status={feed.status}
        added={feed.added}
        available={feed.nextCursor !== null}
        onLoad={() => void feed.loadMore()}
      />
    </>
  );
};

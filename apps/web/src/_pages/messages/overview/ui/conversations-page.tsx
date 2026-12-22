import { notFound } from "next/navigation";
import { MessagesSquareIcon } from "lucide-react";
import {
  conversationQuerySchema,
  Role,
  type ConversationQuery,
} from "@repo/contracts";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@repo/ui/components/empty";
import {
  conversationsApi,
  leaveCursorOfFirstPage,
  pageOrNullOnStaleCursor,
  requireUser,
} from "#shared/api";
import { ROUTES } from "#shared/config";
import { filtersHref, readerTimeZone, singleParam } from "#shared/lib";
import {
  ButtonLink,
  LiveRefresh,
  PageHeading,
  Pager,
  StalePageNotice,
} from "#shared/ui";
import { ConversationCard } from "./conversation-card";

/**
 * The threads the visitor is a side of, the most recently written-to first. Unlike
 * `/bookings`, the list has no halves: `GET /conversations` answers the threads the caller
 * started as a guest and the ones about their listings together, so one scope serves every
 * user. An admin is a side of none of them, and the API refuses them the route; to them
 * this is a URL with nothing behind it.
 *
 * The read is personal, so it is `no-store` and carries no tag. The only parameter the
 * address carries is the cursor: the list has one ordering and nothing to filter by.
 */
export const ConversationsPage = async ({
  searchParams,
}: PageProps<"/messages">) => {
  const viewer = await requireUser(ROUTES.messages);

  if (viewer.role === Role.ADMIN) notFound();

  const query: ConversationQuery = conversationQuerySchema.parse({
    cursor: singleParam((await searchParams).cursor),
  });
  const [page, zone] = await Promise.all([
    pageOrNullOnStaleCursor(
      () => conversationsApi.page(query, { cache: "no-store" }),
      query.cursor,
    ),
    readerTimeZone(),
  ]);
  leaveCursorOfFirstPage(query.cursor, page, ROUTES.messages);

  return (
    <div className="flex flex-col gap-6">
      <PageHeading
        title="Messages"
        description="What you asked hosts, and what guests have asked about your listings, the most recent first."
      />

      {/* A new message moves its thread to the top; a read elsewhere un-bolds it. */}
      {query.cursor === undefined && (
        <LiveRefresh on={["message.created", "conversation.read"]} />
      )}

      {page === null && <StalePageNotice firstPageHref={ROUTES.messages} />}

      {page !== null &&
        (page.items.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <MessagesSquareIcon />
              </EmptyMedia>
              <EmptyTitle>No conversations yet</EmptyTitle>
              <EmptyDescription>
                No conversations yet. Every listing has a box for a question to
                its host.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <ButtonLink href={ROUTES.catalogue}>Browse the stays</ButtonLink>
            </EmptyContent>
          </Empty>
        ) : (
          <ul role="list" className="grid gap-3 *:grid lg:grid-cols-2">
            {page.items.map((conversation) => (
              <li key={conversation.id}>
                <ConversationCard
                  conversation={conversation}
                  readerTimeZone={zone}
                />
              </li>
            ))}
          </ul>
        ))}

      {page !== null && (
        <Pager
          previousHref={
            page.previousCursor === undefined
              ? null
              : filtersHref(ROUTES.messages, {}, page.previousCursor)
          }
          nextHref={
            page.nextCursor !== null
              ? filtersHref(ROUTES.messages, {}, page.nextCursor)
              : null
          }
          firstHref={query.cursor !== undefined ? ROUTES.messages : null}
        />
      )}
    </div>
  );
};

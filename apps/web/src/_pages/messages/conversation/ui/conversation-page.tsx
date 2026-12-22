import Link from "next/link";
import { notFound } from "next/navigation";
import { messageQuerySchema, Role, type MessageQuery } from "@repo/contracts";
import { counterpartName } from "#entities/conversation";
import {
  conversationsApi,
  pageOrNullOnStaleCursor,
  requireUser,
  type ReadOptions,
} from "#shared/api";
import { ROUTES } from "#shared/config";
import {
  orNotFound,
  readerTimeZone,
  requireId,
  singleParam,
} from "#shared/lib";
import { BackLink, ButtonLink, PageHeading, StalePageNotice } from "#shared/ui";
import { LiveThread } from "./live-thread";
import { MarkRead } from "./mark-read";
import { MessageHistory } from "./message-history";
import { SendMessageForm } from "./send-message-form";

/** Personal, like every read of a thread: never cached, never tagged. */
const THREAD_READ: ReadOptions = { cache: "no-store" };

/**
 * One thread, read from its end. The API pages it newest first, so a page is turned the
 * other way round and older batches are prepended in place. Old cursor links still open
 * at the requested position.
 *
 * Who is speaking is said by name, never by address — see `entities/conversation`. Somebody who is
 * neither side gets the API's `404`, and an admin the same: the API refuses them the
 * route, and a thread is not a section of theirs.
 */
export const ConversationPage = async ({
  params,
  searchParams,
}: PageProps<"/messages/[id]">) => {
  const id = requireId((await params).id);
  const viewer = await requireUser(ROUTES.conversation(id));

  if (viewer.role === Role.ADMIN) notFound();

  const query: MessageQuery = messageQuerySchema.parse({
    cursor: singleParam((await searchParams).cursor),
  });

  const [conversation, page, zone] = await Promise.all([
    orNotFound(conversationsApi.get(id, THREAD_READ)),
    orNotFound(
      pageOrNullOnStaleCursor(
        () => conversationsApi.messages(id, query, THREAD_READ),
        query.cursor,
      ),
    ),
    readerTimeZone(),
  ]);
  const latestHref = ROUTES.conversation(id);
  const otherName = counterpartName(conversation);
  // Only the newest page shows the end of the thread, and what it shows is what is read:
  // its first item, which may be newer or older than the thread's `lastMessage` — the two
  // reads race.
  const newestShown = query.cursor === undefined ? page?.items[0] : undefined;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <BackLink href={ROUTES.messages}>All messages</BackLink>

        <PageHeading
          title={conversation.listing.title}
          description={
            <>
              Your conversation with {otherName}.{" "}
              {/* The catalogue page answers 404 for a retired listing; the thread goes on. */}
              <Link
                href={ROUTES.listing(conversation.listingId)}
                className="text-primary underline-offset-4 hover:underline"
              >
                See the listing
              </Link>
            </>
          }
        />
      </div>

      {query.cursor === undefined && (
        <LiveThread conversationId={id} shownUpTo={newestShown?.createdAt} />
      )}

      {page === null ? (
        <StalePageNotice firstPageHref={latestHref} />
      ) : (
        <>
          {query.cursor !== undefined && (
            <ButtonLink
              href={latestHref}
              variant="ghost"
              size="sm"
              className="self-start"
            >
              Back to the latest
            </ButtonLink>
          )}
          <MessageHistory
            conversationId={id}
            viewerId={viewer.id}
            query={query}
            page={page}
            side={conversation.side}
            otherName={otherName}
            zone={zone}
          >
            {conversation.unread && newestShown !== undefined && (
              <MarkRead
                key={`${id}:${newestShown.createdAt}`}
                conversationId={id}
                upTo={newestShown.createdAt}
              />
            )}
          </MessageHistory>
        </>
      )}

      {/* A deleted account closes the thread: the API refuses a message to it, so no box
          is drawn that could only reach that refusal. */}
      {conversation.closed ? (
        <p
          role="status"
          className="rounded-lg border bg-muted px-4 py-3 text-sm text-muted-foreground"
        >
          This conversation is closed: the other side deleted their account. It
          stays here to read, and no new message can be sent.
        </p>
      ) : (
        <SendMessageForm
          conversationId={id}
          earlier={query.cursor !== undefined}
        />
      )}
    </div>
  );
};

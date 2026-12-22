"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import {
  messagePageSchema,
  type ConversationSide,
  type MessagePage,
  type MessageQuery,
} from "@repo/contracts";
import { cn } from "@repo/ui/lib/utils";
import { conversationsApi } from "#shared/api";
import { formatMomentIn, useCursorFeed } from "#shared/lib";
import { LoadMore } from "#shared/ui";

export const MessageHistory = ({
  conversationId,
  viewerId,
  query,
  page,
  side,
  otherName,
  zone,
  children,
}: {
  conversationId: string;
  viewerId: string;
  query: MessageQuery;
  page: MessagePage;
  side: ConversationSide;
  otherName: string;
  zone: string;
  children: ReactNode;
}) => {
  const feed = useCursorFeed({
    key: JSON.stringify(["messages", viewerId, conversationId, query.cursor]),
    first: page,
    read: (cursor, signal) =>
      conversationsApi.messages(
        conversationId,
        { ...query, cursor },
        { cache: "no-store" },
        signal,
      ),
    parse: (snapshot) => messagePageSchema.safeParse(snapshot).data,
  });
  const list = useRef<HTMLOListElement>(null);
  const anchor = useRef<{ element: Element; top: number } | null>(null);

  const loadEarlier = () => {
    void feed.loadMore(() => {
      if (list.current === null) return;
      const element = Array.from(list.current.children).find(
        (row) => row.getBoundingClientRect().bottom > 0,
      );
      if (element !== undefined)
        anchor.current = { element, top: element.getBoundingClientRect().top };
    });
  };

  useLayoutEffect(() => {
    const saved = anchor.current;
    anchor.current = null;
    if (saved === null || !saved.element.isConnected) return;
    const shift = saved.element.getBoundingClientRect().top - saved.top;
    window.scrollBy({ top: shift, behavior: "instant" });
  }, [feed.added, feed.status]);

  return (
    <>
      <LoadMore
        label="Load earlier messages"
        failure="Earlier messages could not be loaded. Try again."
        status={feed.status}
        added={feed.added}
        available={feed.nextCursor !== null}
        onLoad={loadEarlier}
      />
      <div>
        <ol
          ref={list}
          role="list"
          className="flex flex-col gap-3 [overflow-anchor:none]"
        >
          {[...feed.items].reverse().map((message) => {
            const mine = message.sender === side;

            return (
              <li
                key={message.id}
                className={cn(
                  "flex max-w-[85%] flex-col gap-1 sm:max-w-[70%]",
                  mine ? "items-end self-end" : "items-start self-start",
                )}
              >
                <span className="text-xs text-muted-foreground">
                  {mine ? "You" : otherName} ·{" "}
                  {formatMomentIn(message.createdAt, zone)}
                </span>
                <p
                  className={cn(
                    "rounded-xl px-3 py-2 text-sm wrap-break-word whitespace-pre-wrap",
                    mine
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-foreground",
                  )}
                >
                  {message.body}
                </p>
              </li>
            );
          })}
        </ol>
        {children}
      </div>
    </>
  );
};

"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { useListHistory } from "./use-list-history";

type Row = { id: string };
type Page<T> = { items: T[]; nextCursor: string | null };
type Feed<T> = {
  key: string;
  first: Page<T>;
  tail: Page<T> | null;
  added: number;
  /** Rows taken off the screen by `changeLoadedItems`, never brought back by a fold. */
  dropped: string[];
  status: "idle" | "loading" | "error";
};

function unique<T extends Row>(items: T[], after: T[]): T[] {
  const seen = new Set(after.map(({ id }) => id));
  return items.filter(({ id }) => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

/**
 * The rows held below a new first batch: those of the batch it replaces — any of them may
 * have slid out of it — then the loaded ones, minus what the new batch already shows and
 * what was dropped.
 */
export function heldRows<T extends Row>(
  previous: T[],
  loaded: T[],
  first: T[],
  dropped: string[],
): T[] {
  const gone = new Set(dropped);
  return unique(
    [...previous, ...loaded].filter(({ id }) => !gone.has(id)),
    first,
  );
}

export function useCursorFeed<T extends Row>({
  key,
  first,
  read,
  parse,
}: {
  key: string;
  first: Page<T>;
  read: (cursor: string, signal: AbortSignal) => Promise<Page<T>>;
  parse: (snapshot: unknown) => Page<T> | undefined;
}) {
  const [stored, setFeed] = useState<Feed<T>>({
    key,
    first,
    tail: null,
    added: 0,
    dropped: [],
    status: "idle",
  });
  let feed = stored;
  if (stored.key !== key) {
    feed = { key, first, tail: null, added: 0, dropped: [], status: "idle" };
  } else if (stored.first !== first) {
    const tail = stored.tail;
    feed = {
      ...stored,
      first,
      tail: tail && {
        ...tail,
        items: heldRows(
          stored.first.items,
          tail.items,
          first.items,
          stored.dropped,
        ),
      },
      added: 0,
    };
  }
  if (feed !== stored) setFeed(feed);

  const request = useRef<AbortController | null>(null);
  useLayoutEffect(
    () => () => {
      request.current?.abort();
      request.current = null;
    },
    [key],
  );

  // `after` is where the first batch ended when the rows were saved. A first batch that
  // ends elsewhere now would leave a gap or an overlap before them, so they are dropped.
  const snapshot =
    feed.tail === null
      ? undefined
      : { after: feed.first.nextCursor, tail: feed.tail };
  useListHistory(key, snapshot, (value) => {
    if (
      typeof value !== "object" ||
      value === null ||
      !("after" in value) ||
      !("tail" in value)
    ) {
      return;
    }
    const { after } = value;
    const tail = parse(value.tail);
    if (tail !== undefined && request.current === null) {
      setFeed((previous) =>
        previous.key === key &&
        previous.tail === null &&
        previous.first.nextCursor === after
          ? { ...previous, tail }
          : previous,
      );
    }
  });

  const nextCursor =
    feed.tail === null ? first.nextCursor : feed.tail.nextCursor;

  const loadMore = async (beforeAppend?: () => void) => {
    if (nextCursor === null || request.current !== null) return;
    const controller = new AbortController();
    request.current = controller;
    setFeed((previous) => ({ ...previous, status: "loading", added: 0 }));

    try {
      const page = await read(nextCursor, controller.signal);
      if (controller.signal.aborted) return;
      beforeAppend?.();
      setFeed((previous) => {
        const existing = heldRows(
          feed.first.items,
          previous.tail?.items ?? [],
          previous.first.items,
          previous.dropped,
        );
        const added = unique(page.items, [
          ...previous.first.items,
          ...existing,
        ]);
        return {
          ...previous,
          tail: {
            items: [...existing, ...added],
            nextCursor: page.nextCursor === nextCursor ? null : page.nextCursor,
          },
          status: "idle",
          added: added.length,
        };
      });
    } catch {
      if (!controller.signal.aborted) {
        setFeed((previous) => ({ ...previous, status: "error", added: 0 }));
      }
    } finally {
      if (request.current === controller) request.current = null;
    }
  };

  const changeLoadedItems = (change: (items: T[]) => T[]) => {
    setFeed((previous) => {
      const shown = [...previous.first.items, ...(previous.tail?.items ?? [])];
      const kept = new Set(change(shown).map(({ id }) => id));
      return {
        ...previous,
        tail: previous.tail && {
          ...previous.tail,
          items: change(previous.tail.items),
        },
        dropped: [
          ...previous.dropped,
          ...shown.filter(({ id }) => !kept.has(id)).map(({ id }) => id),
        ],
      };
    });
  };

  return {
    items: [...first.items, ...unique(feed.tail?.items ?? [], first.items)],
    nextCursor,
    loadMore,
    changeLoadedItems,
    added: feed.added,
    status: feed.status,
  };
}

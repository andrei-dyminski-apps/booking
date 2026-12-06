"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useEventListener } from "@reactuses/core/useEventListener";
import { SlidersHorizontalIcon } from "lucide-react";
import { Badge } from "@repo/ui/components/badge";
import { Button } from "@repo/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@repo/ui/components/dialog";
import { ButtonLink } from "./button-link";
import { FilterForm } from "./filter-form";

/**
 * Every filter of a list, in a popup — the shell each list's dialog is drawn in, so the
 * slice only says which boxes it has and where they lead. The form inside is
 * `FilterForm`: a `GET` form that writes the search into the URL, navigating to the
 * canonical address itself where there is JavaScript.
 *
 * The dialog is open state and nothing else, and it is here because the navigation is a
 * client one: a document navigation used to take the popup with it, and a soft one leaves
 * it standing. Both ways out of it — the submit and "Clear all" — close it for that reason.
 *
 * The fields are read as they were submitted rather than merged into the search on the
 * screen: a form carries what it carries, so a filter with no box here — and the cursor,
 * which never has one — is left behind exactly as a document submit would leave it.
 */
export const FiltersDialog = ({
  title,
  description = "A search is a link: whatever is applied here ends up in the address bar.",
  action,
  externalTriggerId,
  href,
  sort,
  clearHref,
  submitLabel,
  count,
  children,
}: {
  title: string;
  /** The line under the title; a public list adds that its link can be sent on. */
  description?: string;
  /** The route of the list, where the form posts without JavaScript. */
  action: string;
  /**
   * Lets a control elsewhere open the dialog: a URL fragment of this name opens it on
   * mount (and is removed), and a cancelable window event of this name opens it while it
   * is mounted — see `FindStayLink`. Also the trigger's `id`.
   */
  externalTriggerId?: string;
  /** The canonical address of the submitted fields — see `FilterForm`. */
  href: (fields: Record<string, string>) => string;
  /**
   * The ordering on the screen. It is the toolbar's control rather than one of the boxes,
   * but the form still has to carry it: a form submits every field it has, and without
   * this one the list would fall back to its default order. Left out by a list with one
   * ordering, which then has no box to carry and no `sort=` in what a submit sends.
   */
  sort?: string;
  /**
   * The same search with every filter taken off; `null` when none of the boxes holds one,
   * and "Clear all" would lead back to this page.
   */
  clearHref: string | null;
  submitLabel: string;
  /** How many filters are on, for the badge on the button that opens this. */
  count: number;
  /** The boxes. */
  children: ReactNode;
}) => {
  const [open, setOpen] = useState(false);

  useEventListener(
    externalTriggerId ?? "",
    (event: Event) => {
      event.preventDefault();
      setOpen(true);
    },
    () => (externalTriggerId === undefined ? null : window),
  );

  useEffect(() => {
    if (externalTriggerId === undefined) return;

    let frame: number | undefined;
    const hash = `#${externalTriggerId}`;

    if (window.location.hash === hash) {
      frame = window.requestAnimationFrame(() => {
        if (window.location.hash !== hash) return;

        // Consume the fragment so a reload keeps only the catalogue search.
        const { pathname, search } = window.location;
        window.history.replaceState(null, "", pathname + search);
        setOpen(true);
      });
    }

    return () => {
      if (frame !== undefined) window.cancelAnimationFrame(frame);
    };
  }, [externalTriggerId]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        id={externalTriggerId}
        render={<Button variant="outline" size="sm" />}
      >
        <SlidersHorizontalIcon />
        Filters
        {count > 0 && (
          <Badge variant="default" className="ml-1">
            {count}
          </Badge>
        )}
      </DialogTrigger>

      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <FilterForm
          action={action}
          href={href}
          onNavigate={() => setOpen(false)}
        >
          <div className="-mx-4 grid gap-4 overflow-y-auto overscroll-contain px-4 py-1">
            {children}
          </div>

          {sort !== undefined && (
            <input type="hidden" name="sort" defaultValue={sort} />
          )}

          <DialogFooter>
            {/*
              It closes the dialog like the submit beside it: the boxes are uncontrolled,
              so a soft navigation that left the popup standing would leave them holding
              the filters this link has just taken off.
            */}
            {clearHref !== null && (
              <ButtonLink
                href={clearHref}
                variant="ghost"
                onClick={() => setOpen(false)}
              >
                Clear all
              </ButtonLink>
            )}
            <Button type="submit">{submitLabel}</Button>
          </DialogFooter>
        </FilterForm>
      </DialogContent>
    </Dialog>
  );
};

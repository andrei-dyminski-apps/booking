"use client";

import { useState } from "react";
import { MenuIcon } from "lucide-react";
import type { User } from "@repo/contracts";
import { Button } from "@repo/ui/components/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@repo/ui/components/sheet";
import { ROUTES, SITE_NAME } from "#shared/config";
import { AccountPanel } from "./account-panel";
import { navigationFor } from "./navigation";
import { NavLinks } from "./nav-links";
import { UnreadConversationsDot } from "./unread-conversations-badge";

/**
 * The sidebar on a screen too narrow to keep it open. It is the same list and the same
 * account panel — only the container differs, so a section added to `navigation.ts`
 * appears in both without anybody remembering to add it twice.
 *
 * Closing is a click on a link — the navigation's or the account panel's — or a finished
 * sign-out, rather than a route change watched from an effect: a link to the page already
 * open navigates nowhere, and a sheet waiting for a navigation that never happens would
 * stay over it.
 *
 * The button carries the dot of unread threads, because the badge beside Messages is
 * behind it. It names itself by its content rather than an `aria-label`, so the count the
 * dot adds is part of the name.
 */
export const MobileNav = ({ user }: { user: User | null }) => {
  const [open, setOpen] = useState(false);

  const close = () => {
    setOpen(false);
  };

  const offersMessages = navigationFor(user).some(
    (item) => item.href === ROUTES.messages,
  );

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={<Button variant="ghost" size="icon" className="relative" />}
      >
        <MenuIcon />
        <span className="sr-only">Open the menu</span>
        {offersMessages && <UnreadConversationsDot />}
      </SheetTrigger>

      <SheetContent side="left" className="w-68">
        <SheetHeader className="shrink-0">
          <SheetTitle>{SITE_NAME}</SheetTitle>
          <SheetDescription>Rooms, dates and guests.</SheetDescription>
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain">
          <NavLinks user={user} className="shrink-0 px-3" onNavigate={close} />

          <div className="mt-auto shrink-0 border-t border-border p-3">
            <AccountPanel user={user} onDone={close} />
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
};

import Link from "next/link";
import type { User } from "@repo/contracts";
import { ROUTES, SITE_NAME } from "#shared/config";
import { AccountPanel } from "./account-panel";
import { BrandMark } from "./brand-mark";
import { NavLinks } from "./nav-links";

/**
 * The navigation of the site as a column beside the page rather than a row above it. It
 * appears from `xl` up and is replaced by the sheet behind the header's menu button below
 * that — the same list either way (`navigation.ts`), because two lists would be two role
 * rules to keep in step.
 *
 * It is given the session rather than reading it: the shell asks once and both halves are
 * handed the answer, which is what keeps a page render down to one call to `/auth/me`.
 */
export const Sidebar = ({ user }: { user: User | null }) => (
  <aside className="sticky top-0 hidden h-svh w-64 shrink-0 flex-col gap-6 border-r border-border bg-sidebar px-3 py-4 xl:flex">
    <Link
      href={ROUTES.home}
      className="flex items-center gap-2 rounded-lg px-2 py-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <BrandMark />
      <span className="font-semibold tracking-tight">{SITE_NAME}</span>
    </Link>

    {/* On a short window the links scroll, and the way out stays on the screen. The padding
        keeps their focus rings inside the box that clips them. */}
    <NavLinks
      user={user}
      className="-m-1 min-h-0 flex-1 overflow-y-auto overscroll-contain p-1"
    />

    <div className="shrink-0">
      <AccountPanel user={user} />
    </div>
  </aside>
);

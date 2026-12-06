import Link from "next/link";
import type { User } from "@repo/contracts";
import { ROUTES, SITE_NAME } from "#shared/config";
import { ButtonLink } from "#shared/ui";
import { AccountNotifications } from "./account-notifications";
import { BrandMark } from "./brand-mark";
import { FindStayLink } from "./find-stay-link";
import { MobileNav } from "./mobile-nav";
import { ServiceWorker } from "./service-worker";
import { SessionRecovery } from "./session-recovery";
import { ThemeToggle } from "./theme-toggle";
import { TimeZoneCookie } from "./time-zone-cookie";

/**
 * The bar above the page. Most of the navigation moved into the sidebar beside it, so
 * what is left here is what belongs to the window rather than to the site: the way to
 * open that navigation on a narrow screen, the theme, the two calls to action a
 * stranger has, and the notification bell of somebody who is not one.
 *
 * It is handed the session instead of reading one — `AppShell` asks once for the whole
 * shell. `null` there means "no live access token", which is not the same as signed out,
 * hence `SessionRecovery` beside it: the one thing about a session that only the browser
 * can settle. `TimeZoneCookie` is the other thing only the browser knows: its own clock,
 * and `ServiceWorker` the worker only a browser can install.
 */
export const Header = ({ user }: { user: User | null }) => (
  <header className="sticky top-0 z-30 h-(--app-header-height) shrink-0 border-b border-border bg-background/80 backdrop-blur-sm supports-backdrop-filter:bg-background/60">
    <div className="flex h-full items-center gap-2 px-4 sm:px-6">
      <div className="-ml-2 xl:hidden">
        <MobileNav user={user} />
      </div>

      <Link
        href={ROUTES.home}
        className="flex min-w-0 items-center gap-2 font-semibold tracking-tight xl:hidden"
      >
        <BrandMark className="size-7" />
        <span className="truncate">{SITE_NAME}</span>
      </Link>

      <SessionRecovery signedIn={user !== null} />
      <TimeZoneCookie signedIn={user !== null} />
      <ServiceWorker userId={user?.id ?? null} />

      <div className="-mr-2 ml-auto flex items-center gap-2">
        <FindStayLink />

        {user === null && (
          <>
            <ButtonLink
              href={ROUTES.login}
              variant="ghost"
              size="sm"
              className="hidden sm:inline-flex"
            >
              Sign in
            </ButtonLink>
            <ButtonLink href={ROUTES.register} size="sm">
              Sign up
            </ButtonLink>
          </>
        )}

        {/* Only for a session: the stream behind both is the account's own. */}
        {user !== null && <AccountNotifications />}

        <ThemeToggle />
      </div>
    </div>
  </header>
);

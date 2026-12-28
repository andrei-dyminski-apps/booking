import Link from "next/link";
import { cn } from "@repo/ui/lib/utils";
import {
  AUTHOR_NAME,
  AUTHOR_URL,
  REPOSITORY_URL,
  ROUTES,
  SITE_NAME,
  TECH_STACK,
} from "#shared/config";
import { CONTENT_FRAME, ExternalLink } from "#shared/ui";

// The padding and the gap between the links put their centres 24px apart, the spacing
// PageSpeed's touch target audit asks of a text-xs link; gap-2 on the left keeps its
// lines level with them.
const LINK_CLASS = "inline-flex py-0.5 items-center hover:text-foreground";

/**
 * The quiet end of every page: what this is, what it is built on, where to read the code
 * and who signed it. It is a portfolio piece, so it says so, and it says that the
 * payments are a sandbox before anybody reaches a card form.
 *
 * It carries no navigation beyond the page about the project itself: the sidebar already
 * offers every section, and a second list would be one more place for the role rules to
 * drift.
 */
export const SiteFooter = () => (
  <footer className="border-t border-border">
    <div
      className={cn(
        CONTENT_FRAME,
        "flex flex-col gap-3 py-5 text-xs text-muted-foreground sm:flex-row sm:items-start sm:justify-between",
      )}
    >
      <div className="flex flex-col gap-2">
        <p>
          {SITE_NAME} — a portfolio project. Payments run in Stripe test mode:
          no real money moves.
        </p>
        <p>{TECH_STACK.join(" · ")}</p>
      </div>
      <div className="flex flex-col gap-1 sm:items-end">
        <div className="flex gap-4">
          <Link href={ROUTES.readme} className={LINK_CLASS}>
            How it is built
          </Link>
          <ExternalLink href={REPOSITORY_URL} icon className={LINK_CLASS}>
            Source code
          </ExternalLink>
        </div>
        <p>
          © {new Date().getFullYear()}{" "}
          <ExternalLink href={AUTHOR_URL} icon className={LINK_CLASS}>
            {AUTHOR_NAME}
          </ExternalLink>
        </p>
      </div>
    </div>
  </footer>
);

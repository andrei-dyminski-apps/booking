import type { Metadata } from "next";
import { Suspense } from "react";
import { ArrowRightIcon, ExternalLinkIcon } from "lucide-react";
import { ActorKind } from "@repo/contracts";
import {
  FEATURED_HIGHLIGHTS,
  HIGHLIGHTS,
  HighlightTiles,
} from "#entities/highlight";
import { currentUser } from "#shared/api";
import {
  ACCOUNT_DELETED_PARAM,
  REPOSITORY_URL,
  ROUTES,
  SITE_NAME,
} from "#shared/config";
import { singleParam } from "#shared/lib";
import { ButtonLink } from "#shared/ui";
import { LatestListings, LatestListingsSkeleton } from "./latest-listings";
import { RetireDevicePush } from "./retire-device-push";

/**
 * The address without its query: a campaign's tag or the notice of a deleted account is
 * the same page. The title and the description are the layout's own.
 */
export const metadata: Metadata = {
  alternates: { canonical: ROUTES.home },
};

export const HomePage = async ({ searchParams }: PageProps<"/">) => {
  const user = await currentUser();
  const deleted =
    singleParam((await searchParams)[ACCOUNT_DELETED_PARAM.key]) ===
    ACCOUNT_DELETED_PARAM.value;
  const offersDemo = user === null && Boolean(process.env.DEMO_PASSWORD);

  return (
    <div className="flex flex-col gap-6 sm:gap-8">
      {user === null && deleted && (
        <p
          role="status"
          className="rounded-lg border bg-muted px-4 py-3 text-sm"
        >
          Your account has been deleted. Your past stays stay on record without
          your name, and the email address is free to register again.
          <RetireDevicePush />
        </p>
      )}

      <section className="flex flex-col items-start gap-6">
        <div className="flex flex-col gap-4">
          <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
            {SITE_NAME}, a booking marketplace built end to end
          </h1>
          <p className="max-w-3xl text-base text-pretty text-muted-foreground sm:text-lg">
            A portfolio project that works like the real thing: find a stay,
            hold it for 15 minutes and pay with a Stripe test card. No real
            money moves.
          </p>
        </div>

        <div className="flex w-full flex-wrap gap-3 max-sm:flex-col">
          {offersDemo &&
            DEMO_ACCOUNTS.map(({ kind, label }) => (
              <ButtonLink key={kind} href={ROUTES.demoLogin(kind)} size="lg">
                {label}
                <ArrowRightIcon />
              </ButtonLink>
            ))}
          <ButtonLink
            href={ROUTES.catalogue}
            variant={offersDemo ? "outline" : "default"}
            size="lg"
          >
            Browse stays
            <ArrowRightIcon />
          </ButtonLink>
        </div>
      </section>

      <section
        aria-labelledby="highlights-heading"
        className="flex flex-col gap-5"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2
            id="highlights-heading"
            className="text-xl font-semibold tracking-tight sm:text-2xl"
          >
            Under the hood
          </h2>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href={ROUTES.readme} variant="outline">
              All {HIGHLIGHTS.length} decisions
              <ArrowRightIcon />
            </ButtonLink>
            <ButtonLink
              href={ROUTES.apiDocs}
              target="_blank"
              prefetch={false}
              variant="outline"
            >
              API docs
              <ExternalLinkIcon aria-hidden />
              <span className="sr-only"> (opens in a new tab)</span>
            </ButtonLink>
            <ButtonLink href={REPOSITORY_URL} variant="outline">
              Source on GitHub
              <ExternalLinkIcon />
            </ButtonLink>
          </div>
        </div>

        <HighlightTiles highlights={FEATURED_HIGHLIGHTS} />
      </section>

      {/* Streamed after the page: nothing above waits for the listings. */}
      <Suspense fallback={<LatestListingsSkeleton />}>
        <LatestListings />
      </Suspense>
    </div>
  );
};

const DEMO_ACCOUNTS = [
  { kind: ActorKind.GUEST, label: "Sign in as demo guest" },
  { kind: ActorKind.HOST, label: "Sign in as demo host" },
  { kind: ActorKind.ADMIN, label: "Sign in as demo admin" },
];

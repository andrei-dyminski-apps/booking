import { Suspense } from "react";
import Link from "next/link";
import {
  ArrowRightIcon,
  BracesIcon,
  CreditCardIcon,
  ExternalLinkIcon,
  FlaskConicalIcon,
  KeyRoundIcon,
  ShieldCheckIcon,
  TimerResetIcon,
  type LucideIcon,
} from "lucide-react";
import { ActorKind, earliestToday } from "@repo/contracts";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@repo/ui/components/card";
import { currentUser } from "#shared/api";
import {
  ACCOUNT_DELETED_PARAM,
  REPOSITORY_URL,
  ROUTES,
  SITE_NAME,
  type ReadmeAnchor,
} from "#shared/config";
import { singleParam } from "#shared/lib";
import { ButtonLink } from "#shared/ui";
import { LatestListings, LatestListingsSkeleton } from "./latest-listings";
import { RetireDevicePush } from "./retire-device-push";
import { StaySearch } from "./stay-search";

export const HomePage = async ({ searchParams }: PageProps<"/">) => {
  const user = await currentUser();
  const deleted =
    singleParam((await searchParams)[ACCOUNT_DELETED_PARAM.key]) ===
    ACCOUNT_DELETED_PARAM.value;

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
            Book a stay on {SITE_NAME}
          </h1>
          <p className="text-base text-pretty text-muted-foreground sm:text-lg">
            Find a place for your dates, hold it for 15 minutes and confirm your
            booking with a Stripe test payment.
          </p>
        </div>

        <StaySearch earliest={earliestToday()} />

        {user === null && process.env.DEMO_PASSWORD && (
          <div className="flex w-full flex-wrap items-center gap-3 max-sm:flex-col max-sm:items-stretch">
            <p className="text-sm text-muted-foreground">
              Or look around with a demo account:
            </p>
            {DEMO_ACCOUNTS.map(({ kind, label }) => (
              <ButtonLink
                key={kind}
                href={ROUTES.demoLogin(kind)}
                variant="outline"
              >
                {label}
                <ArrowRightIcon />
              </ButtonLink>
            ))}
          </div>
        )}
      </section>

      {/* Streamed after the page: the search does not wait for the listings. */}
      <Suspense fallback={<LatestListingsSkeleton />}>
        <LatestListings />
      </Suspense>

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
              How it is built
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

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {HIGHLIGHTS.map(({ title, description, section, icon: Icon }) => (
            <Link
              key={title}
              href={ROUTES.readmeSection(section)}
              className="flex rounded-xl ring-ring/50 transition-shadow duration-200 outline-none hover:ring-3 focus-visible:ring-3"
            >
              <Card className="w-full">
                <CardHeader className="flex items-center gap-3">
                  <span
                    aria-hidden
                    className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted"
                  >
                    <Icon className="size-4" />
                  </span>
                  <CardTitle>{title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <CardDescription>{description}</CardDescription>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
};

const DEMO_ACCOUNTS = [
  { kind: ActorKind.GUEST, label: "Sign in as demo guest" },
  { kind: ActorKind.HOST, label: "Sign in as demo host" },
  { kind: ActorKind.ADMIN, label: "Sign in as demo admin" },
];

/** The few decisions worth a visitor's first minute; the rest are a link away on `/readme`. */
const HIGHLIGHTS: {
  title: string;
  description: string;
  /** The heading of `/readme` the tile links to. */
  section: ReadmeAnchor;
  icon: LucideIcon;
}[] = [
  {
    title: "No double bookings",
    description:
      "A row lock queues competing holds, and a Postgres constraint over the dates makes overlapping stays impossible to write.",
    section: "concurrent-booking",
    icon: ShieldCheckIcon,
  },
  {
    title: "Payments that survive failure",
    description:
      "Stripe authorizes first and captures on confirmation. Signed webhooks land in an inbox, and hosts are paid through Connect.",
    section: "payments",
    icon: CreditCardIcon,
  },
  {
    title: "Leases instead of locks",
    description:
      "A call to Stripe holds a lease on the booking, not a database connection, so a slow provider or a crashed worker blocks nobody.",
    section: "leases",
    icon: TimerResetIcon,
  },
  {
    title: "One contract, two sides",
    description:
      "The same Zod schemas validate requests in NestJS, parse responses and forms in Next.js, and hold the price and refund rules.",
    section: "api-contract",
    icon: BracesIcon,
  },
  {
    title: "Rotating sessions",
    description:
      "Tokens live in httpOnly cookies behind a same-origin proxy. Reusing a spent refresh token revokes the whole family.",
    section: "authentication",
    icon: KeyRoundIcon,
  },
  {
    title: "Tested end to end",
    description:
      "API specs run on real Postgres and Redis, and Playwright drives the whole site in CI, against Stripe's sandbox and on the live demo.",
    section: "continuous-integration",
    icon: FlaskConicalIcon,
  },
];

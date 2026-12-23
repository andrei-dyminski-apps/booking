import Link from "next/link";
import {
  ActivityIcon,
  ArrowRightIcon,
  BanknoteIcon,
  BellRingIcon,
  BracesIcon,
  CreditCardIcon,
  ExternalLinkIcon,
  FlaskConicalIcon,
  GaugeIcon,
  KeyRoundIcon,
  LayersIcon,
  MapIcon,
  RadioIcon,
  RocketIcon,
  SearchIcon,
  ShieldCheckIcon,
  TimerResetIcon,
  type LucideIcon,
} from "lucide-react";
import { ActorKind } from "@repo/contracts";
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
import { RetireDevicePush } from "./retire-device-push";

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

        {user === null && process.env.DEMO_PASSWORD && (
          <div className="flex w-full gap-3 max-sm:flex-col">
            <ButtonLink href={ROUTES.demoLogin(ActorKind.GUEST)} size="lg">
              Sign in as demo guest
              <ArrowRightIcon />
            </ButtonLink>
            <ButtonLink href={ROUTES.demoLogin(ActorKind.HOST)} size="lg">
              Sign in as demo host
              <ArrowRightIcon />
            </ButtonLink>
            <ButtonLink href={ROUTES.demoLogin(ActorKind.ADMIN)} size="lg">
              Sign in as demo admin
              <ArrowRightIcon />
            </ButtonLink>
          </div>
        )}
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
            Under the hood, click for details
          </h2>
          <ButtonLink href={REPOSITORY_URL} variant="outline">
            Source on GitHub
            <ExternalLinkIcon />
          </ButtonLink>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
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
      "A row lock queues competing holds, an EXCLUDE constraint over the date range makes overlapping stays unwritable, and a BullMQ job releases an unpaid hold on time.",
    section: "concurrent-booking",
    icon: ShieldCheckIcon,
  },
  {
    title: "Authorize, then capture",
    description:
      "The 15-minute hold is a Stripe authorization captured on confirmation; signed webhooks land in an inbox that an idempotent worker drains with backoff.",
    section: "payments",
    icon: CreditCardIcon,
  },
  {
    title: "Payouts through Connect",
    description:
      "Hosts are paid through Stripe Connect once a stay begins, with the fees they owe withheld, and refunds follow a cancellation policy frozen onto each stay.",
    section: "payments",
    icon: BanknoteIcon,
  },
  {
    title: "Leases instead of locks",
    description:
      "Work that calls Stripe holds a per-booking lease on the database clock, renewed every third of its term, so a slow provider never pins a pool connection and a crashed worker cannot hold a stay for good.",
    section: "leases",
    icon: TimerResetIcon,
  },
  {
    title: "One contract, two sides",
    description:
      "Zod schemas validate requests in Nest, parse responses and forms in Next, hold the price and refund rules both sides compute with, and brand money as whole cents.",
    section: "api-contract",
    icon: BracesIcon,
  },
  {
    title: "Rotating sessions",
    description:
      "argon2id and a JWT pair in httpOnly cookies, re-issued by a same-origin BFF proxy; reusing a burned refresh token revokes its whole family.",
    section: "authentication",
    icon: KeyRoundIcon,
  },
  {
    title: "Live notifications",
    description:
      "One Server-Sent Events stream per browser, shared between its tabs, fanned out across API instances through Redis pub/sub and self-correcting on every event.",
    section: "notifications-and-the-event-stream",
    icon: RadioIcon,
  },
  {
    title: "Push and mail outboxes",
    description:
      "Push and email leave through Postgres outboxes with retries; a push shows its text only to the account it was sent to, mail keeps one idempotency key, waits out a Resend quota and takes replies by email, and the site installs as a PWA.",
    section: "push-notifications-and-the-installed-app",
    icon: BellRingIcon,
  },
  {
    title: "Feature-sliced frontend",
    description:
      "Next.js 16 App Router laid out by Feature-Sliced Design and checked by Steiger, forms on react-hook-form posting to Server Actions, a shadcn design system as its own package.",
    section: "interface",
    icon: LayersIcon,
  },
  {
    title: "A catalogue worth linking",
    description:
      "Filters live in the URL, pages are keyset rather than offset, server renders are cached and tagged, and JSON-LD with a sitemap is there for crawlers.",
    section: "the-catalogue",
    icon: SearchIcon,
  },
  {
    title: "Search by the map",
    description:
      "Prices as markers on a Google map that searches as it pans, the area written into the URL on a coarse grid so nearby visitors share a cached answer; a listing shows a circle rather than its address, and the form finds one through Places.",
    section: "setting-up-the-maps-key",
    icon: MapIcon,
  },
  {
    title: "100 across Lighthouse",
    description:
      "This page scores 100 for performance, accessibility, best practices and SEO on mobile and desktop, and the catalogue does on mobile: rendered on the server, system fonts, no layout shift, the map loaded only once it is on the screen.",
    section: "performance",
    icon: GaugeIcon,
  },
  {
    title: "Tested on three targets",
    description:
      "Unit specs, API e2e on real Postgres and Redis, and a Playwright suite on a hermetic Docker stack run in CI on every push; the same scenarios also run against the Stripe sandbox and, on a schedule, the live demo.",
    section: "continuous-integration",
    icon: FlaskConicalIcon,
  },
  {
    title: "Shipped as code",
    description:
      "The web deploys to Vercel and the API to Railway from a TypeScript config, in neighbouring regions; migrations run before a new instance starts, and a health check keeps the old one serving until Postgres and Redis answer.",
    section: "deployment",
    icon: RocketIcon,
  },
  {
    title: "Errors seen, data kept",
    description:
      "Sentry on both sides: browser events tunnelled through the site's own origin under its CSP, one request id joining the Vercel and Railway logs, request and user data dropped before sending, source maps uploaded on deploy.",
    section: "sentry",
    icon: ActivityIcon,
  },
];

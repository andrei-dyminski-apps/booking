import {
  ActivityIcon,
  BanknoteIcon,
  BellRingIcon,
  BracesIcon,
  CreditCardIcon,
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
import type { ReadmeAnchor } from "#shared/config";

/** One thing about how the site is built that is worth a visitor's minute. */
export type Highlight = {
  title: string;
  description: string;
  /** The heading of `/readme` the tile links to. */
  section: ReadmeAnchor;
  icon: LucideIcon;
};

/** The few the home page shows, in its order. */
export const FEATURED_HIGHLIGHTS: readonly Highlight[] = [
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

/** All of them, as `/readme` opens with: the home page's first, then the rest. */
export const HIGHLIGHTS: readonly Highlight[] = [
  ...FEATURED_HIGHLIGHTS,
  {
    title: "Payouts and refunds",
    description:
      "Hosts are paid once a stay begins, with the fees they owe withheld. Refunds follow a cancellation policy frozen onto each stay.",
    section: "payments",
    icon: BanknoteIcon,
  },
  {
    title: "Live notifications",
    description:
      "One Server-Sent Events stream per browser, shared between its tabs and fanned out across API instances through Redis.",
    section: "notifications-and-the-event-stream",
    icon: RadioIcon,
  },
  {
    title: "Push and mail outboxes",
    description:
      "Push and email leave through Postgres outboxes with retries, and the site installs as an app.",
    section: "push-notifications-and-the-installed-app",
    icon: BellRingIcon,
  },
  {
    title: "A catalogue worth linking",
    description:
      "Filters live in the URL, pages are keyset rather than offset, and server renders are cached and tagged.",
    section: "the-catalogue",
    icon: SearchIcon,
  },
  {
    title: "Search by the map",
    description:
      "Prices on a Google map that searches as it pans. A listing shows a circle around it, never its address.",
    section: "the-catalogue",
    icon: MapIcon,
  },
  {
    title: "Feature-sliced frontend",
    description:
      "Next.js App Router laid out by Feature-Sliced Design and checked by Steiger, with the design system as its own package.",
    section: "interface",
    icon: LayersIcon,
  },
  {
    title: "~100 across Lighthouse",
    description:
      "Pages rendered on the server, system fonts, no layout shift, and a map that loads only once it is needed.",
    section: "performance",
    icon: GaugeIcon,
  },
  {
    title: "Shipped as code",
    description:
      "The web on Vercel, the API on Railway from a TypeScript config. Migrations run before a new instance starts.",
    section: "deployment",
    icon: RocketIcon,
  },
  {
    title: "Errors seen, data kept",
    description:
      "Sentry on both sides, with one request id joining the logs, and personal data dropped before anything is sent.",
    section: "sentry",
    icon: ActivityIcon,
  },
];

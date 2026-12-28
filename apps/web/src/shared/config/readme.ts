/**
 * What `/readme` renders, in the page's order: the files of the repository, by their path
 * in it, and the sections of each by the anchor GitHub gives the heading. A section brings
 * everything under its heading, up to the next one of its level. The page holds them all
 * under one address, so an anchor may appear once.
 */
export const README_SOURCES = [
  { file: "README.md", sections: ["architecture", "interesting-decisions"] },
  {
    file: "docs/booking-and-payments.md",
    sections: ["concurrent-booking", "payments", "leases"],
  },
  { file: "docs/api.md", sections: ["api-contract"] },
  { file: "docs/authentication.md", sections: ["authentication"] },
  {
    file: "docs/notifications.md",
    sections: [
      "notifications-and-the-event-stream",
      "push-notifications-and-the-installed-app",
    ],
  },
  { file: "docs/catalogue.md", sections: ["the-catalogue"] },
  { file: "docs/frontend.md", sections: ["interface"] },
  {
    file: "docs/development.md",
    sections: ["load-test", "continuous-integration"],
  },
  { file: "docs/deployment.md", sections: ["deployment"] },
] as const;

export type ReadmeFile = (typeof README_SOURCES)[number]["file"];

/** Headings nested in those sections that the site links to as well. */
export const README_SUBSECTIONS = ["performance", "sentry"] as const;

/** An anchor of `/readme` the site may link to; the page's spec holds each to a heading. */
export type ReadmeAnchor =
  | (typeof README_SOURCES)[number]["sections"][number]
  | (typeof README_SUBSECTIONS)[number];

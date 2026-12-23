/**
 * The sections of the root README that `/readme` renders, by the anchor GitHub gives each
 * heading. A section brings everything under its heading, up to the next one of its level.
 * The page keeps the README's own order.
 */
export const README_SECTIONS = [
  "architecture",
  "interesting-decisions",
  "api-contract",
  "interface",
  "notifications-and-the-event-stream",
  "push-notifications-and-the-installed-app",
  "the-catalogue",
  "concurrent-booking",
  "payments",
  "leases",
  "authentication",
  "continuous-integration",
  "deployment",
] as const;

/** Headings inside those sections that the site links to as well. */
export const README_SUBSECTIONS = [
  "performance",
  "sentry",
  "setting-up-the-maps-key",
] as const;

/** An anchor of `/readme` the site may link to; the page's spec holds each to a heading. */
export type ReadmeAnchor =
  (typeof README_SECTIONS)[number] | (typeof README_SUBSECTIONS)[number];

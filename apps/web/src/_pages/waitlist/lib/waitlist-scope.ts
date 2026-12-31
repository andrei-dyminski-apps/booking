import { MAX_WAITLIST_ENTRIES, StayParty } from "@repo/contracts";

/** What the list is called on each side, for the page and for its skeleton. */
type Scope = { title: string; lead: string; empty: string };

export const SCOPE: Record<StayParty, Scope> = {
  [StayParty.GUEST]: {
    title: "Your waitlist",
    lead: `Nights somebody else holds. You get a notification when they come free, and whoever books first takes them. Up to ${String(MAX_WAITLIST_ENTRIES)} at a time.`,
    empty:
      "You are not waiting for any nights. Pick taken dates on a listing to join.",
  },
  [StayParty.HOST]: {
    title: "Waitlist on your listings",
    lead: "Nights guests want on your listings and could not take. Who waits stays theirs to say until they book.",
    empty: "Nobody is waiting for nights on your listings.",
  },
};

/** An admin's, which has no sides. */
export const ADMIN_SCOPE: Scope = {
  title: "Every waitlist",
  lead: "Every range waited for on the site, and who waits for it.",
  empty: "Nobody is waiting for any nights.",
};

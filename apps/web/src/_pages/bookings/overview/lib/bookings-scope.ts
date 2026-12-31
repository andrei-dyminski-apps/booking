import { StayParty } from "@repo/contracts";

/** What the list is called on each side, for the page and for its skeleton. */
type Scope = { title: string; empty: string; lead: string };

export const SCOPE: Record<StayParty, Scope> = {
  [StayParty.GUEST]: {
    title: "Your trips",
    lead: "Every stay you have booked, and where each one stands.",
    empty: "Nothing booked yet. The catalogue is where a stay starts.",
  },
  [StayParty.HOST]: {
    title: "Hosting",
    lead: "Every stay taken against your listings. Cancelling one is the guest's to do, not yours.",
    empty: "Nobody has booked your listings yet — or you have none on offer.",
  },
};

/** An admin's, which has no sides. */
export const ADMIN_SCOPE: Scope = {
  title: "All bookings",
  lead: "Every stay on the site and where it stands, newest first.",
  empty: "There are no bookings at all yet.",
};

import { Canceller, ConversationSide } from "../../src/generated/prisma/client";
import type { UserKey } from "./accounts";
import type { ListingKey } from "./listings";

type Stay = {
  guest: UserKey;
  listing: ListingKey;
  from: number;
  to: number;
  nonRefundable?: boolean;
};

// Offsets are relative to the UTC day the seed runs.
export const upcomingStays: Stay[] = [
  { guest: "guest", listing: "harbourLoft", from: 10, to: 14 },
  {
    guest: "guest",
    listing: "harbourLoft",
    from: 19,
    to: 21,
    nonRefundable: true,
  },
  { guest: "guest", listing: "pinesCottage", from: 12, to: 16 },
  { guest: "guest", listing: "marketStudio", from: 40, to: 53 },
  { guest: "guest", listing: "farmhouse", from: 5, to: 9 },
  { guest: "guest", listing: "vineyardCottage", from: 30, to: 37 },
  { guest: "alex", listing: "pinesCottage", from: 20, to: 23 },
  { guest: "otherAlex", listing: "marketStudio", from: 8, to: 11 },
  { guest: "sam", listing: "farmhouse", from: 15, to: 18 },
  { guest: "sam", listing: "treeLineCabin", from: 25, to: 28 },
  { guest: "host", listing: "marketStudio", from: 25, to: 29 },
  { guest: "freya", listing: "harbourLoft", from: 30, to: 34 },
  { guest: "julian", listing: "harbourLoft", from: 34, to: 38 },
  { guest: "noa", listing: "canalAttic", from: 7, to: 12 },
  { guest: "ellis", listing: "beachHouse", from: 44, to: 49 },
  { guest: "leo", listing: "alfamaCourtyard", from: 10, to: 14 },
  {
    guest: "devon",
    listing: "alfamaCourtyard",
    from: 22,
    to: 26,
    nonRefundable: true,
  },
  { guest: "fatima", listing: "arroiosStudio", from: 3, to: 7 },
  { guest: "leila", listing: "belemHouse", from: 26, to: 30 },
  { guest: "host", listing: "gracaTerrace", from: 12, to: 15 },
  { guest: "lucia", listing: "vinohradyFlat", from: 14, to: 19 },
  { guest: "freya", listing: "karlinLoft", from: 14, to: 17 },
  {
    guest: "guest",
    listing: "pragaWorkshop",
    from: 15,
    to: 19,
    nonRefundable: true,
  },
  { guest: "ellis", listing: "pragaWorkshop", from: 27, to: 31 },
  { guest: "hana", listing: "powisleApartment", from: 15, to: 20 },
  { guest: "otherAlex", listing: "oldTownWarsaw", from: 14, to: 18 },
  { guest: "kasia", listing: "westEndFlat", from: 23, to: 28 },
  {
    guest: "julian",
    listing: "waterfrontFlat",
    from: 36,
    to: 42,
    nonRefundable: true,
  },
  { guest: "sam", listing: "northVanSuite", from: 8, to: 12 },
  { guest: "noa", listing: "kyotoTownhouse", from: 34, to: 40 },
  { guest: "leila", listing: "taipeiFlat", from: 41, to: 45 },
  { guest: "leo", listing: "wellingtonFlat", from: 14, to: 18 },
  { guest: "fatima", listing: "marrakeshRiad", from: 28, to: 35 },
];

type Review = { rating: number; comment: string };

export const pastStays: Array<Stay & { byGuest?: Review; byOwner?: Review }> = [
  {
    guest: "guest",
    listing: "harbourLoft",
    from: -40,
    to: -36,
    byGuest: {
      rating: 5,
      comment:
        "The light off the water in the morning is worth the stairs. Spotless, and the kitchen really does fit four.",
    },
    byOwner: {
      rating: 5,
      comment:
        "Left the loft as they found it and kept to the check-out time. Welcome back any time.",
    },
  },
  {
    guest: "guest",
    listing: "pinesCottage",
    from: -25,
    to: -21,
    byGuest: {
      rating: 4,
      comment:
        "Exactly the quiet we came for. The stove takes some getting used to, the forest does not.",
    },
  },
  { guest: "guest", listing: "marketStudio", from: -9, to: -6 },
  {
    guest: "freya",
    listing: "harbourLoft",
    from: -23,
    to: -19,
    byGuest: {
      rating: 4,
      comment:
        "Lovely view and a useful kitchen. The stairs are narrow, so pack light if you can.",
    },
  },
  {
    guest: "leo",
    listing: "harbourLoft",
    from: -14,
    to: -11,
    byGuest: {
      rating: 5,
      comment:
        "We cooked dinner twice and spent most of the mornings watching the ferries.",
    },
    byOwner: {
      rating: 5,
      comment:
        "Leo gave a clear arrival time and let us know when they had checked out.",
    },
  },
  {
    guest: "guest",
    listing: "alfamaCourtyard",
    from: -69,
    to: -65,
    byGuest: {
      rating: 4,
      comment:
        "The courtyard was lovely at breakfast. The smaller bedroom gets little daylight.",
    },
    byOwner: {
      rating: 5,
      comment:
        "Maya asked about rubbish collection and left the bins sorted for us.",
    },
  },
  {
    guest: "ellis",
    listing: "alfamaCourtyard",
    from: -32,
    to: -27,
    byGuest: {
      rating: 5,
      comment:
        "We could walk down to the waterfront in ten minutes. The courtyard stayed cool in the afternoon.",
    },
    byOwner: {
      rating: 4,
      comment:
        "Friendly and left the flat tidy. A heads-up about the late arrival would have helped.",
    },
  },
  {
    guest: "noa",
    listing: "arroiosStudio",
    from: -17,
    to: -13,
    byGuest: {
      rating: 5,
      comment:
        "The desk was comfortable for two days of remote work. The café next door opens early.",
    },
  },
  {
    guest: "alex",
    listing: "belemHouse",
    from: -52,
    to: -47,
    byOwner: {
      rating: 5,
      comment:
        "The group took good care of the garden and left the kitchen spotless.",
    },
  },
  {
    guest: "leila",
    listing: "marketStudio",
    from: -31,
    to: -28,
    byGuest: {
      rating: 3,
      comment:
        "Handy for the trams and a short visit. The market deliveries were loud early in the morning.",
    },
  },
  {
    guest: "julian",
    listing: "vinohradyFlat",
    from: -37,
    to: -32,
    byGuest: {
      rating: 5,
      comment:
        "A comfortable place to read after a long day walking. We liked the baker's sourdough.",
    },
    byOwner: {
      rating: 5,
      comment:
        "Easy to reach and followed the instructions for returning the keys.",
    },
  },
  {
    guest: "fatima",
    listing: "pragaWorkshop",
    from: -18,
    to: -13,
    byGuest: {
      rating: 4,
      comment:
        "Great table for working together. The bedroom was quieter than the living room.",
    },
    byOwner: {
      rating: 5,
      comment:
        "Fatima checked whether we had an extra chair before arriving and returned it to the store room.",
    },
  },
  {
    guest: "hana",
    listing: "pragaWorkshop",
    from: -48,
    to: -43,
    byGuest: {
      rating: 5,
      comment:
        "Good tram links and plenty of space to spread out. The courtyard was quiet in the evening.",
    },
  },
  {
    guest: "sam",
    listing: "westEndFlat",
    from: -21,
    to: -17,
    byGuest: {
      rating: 5,
      comment:
        "An easy walk to the park. The bike room was exactly what we needed.",
    },
    byOwner: {
      rating: 5,
      comment: "Sam labelled both bikes and kept the shared bike room clear.",
    },
  },
  {
    guest: "freya",
    listing: "waterfrontFlat",
    from: -66,
    to: -60,
    byGuest: {
      rating: 4,
      comment:
        "The seawall was a highlight. We could hear some street noise from the front bedroom.",
    },
  },
  {
    guest: "guest",
    listing: "treeLineCabin",
    from: -75,
    to: -70,
    byOwner: {
      rating: 5,
      comment:
        "Maya left the cabin ready for the next guests and put the spare firewood back under cover.",
    },
  },
  {
    guest: "kasia",
    listing: "wellingtonFlat",
    from: -40,
    to: -35,
    byGuest: {
      rating: 5,
      comment:
        "Worth the steps for the sheltered deck. The bus stop up the hill was useful with luggage.",
    },
    byOwner: {
      rating: 5,
      comment:
        "Kasia kept us updated when the ferry was delayed and checked out right on time.",
    },
  },
  {
    guest: "devon",
    listing: "bergenHouse",
    from: -55,
    to: -52,
    byGuest: {
      rating: 4,
      comment:
        "The view was as described and there was plenty of room to dry coats. The staircase is steep.",
    },
  },
  {
    guest: "guest",
    listing: "oldGuesthouse",
    from: -96,
    to: -92,
    byGuest: {
      rating: 4,
      comment:
        "The courtyard was quiet even on the weekend. The printed guide to the neighbourhood was thoughtful.",
    },
  },
];

export const cancelledStays: Array<
  Stay & {
    cancelledBy: typeof Canceller.guest | typeof Canceller.host;
    reason?: string;
    daysAgo: number;
  }
> = [
  {
    guest: "guest",
    listing: "harbourLoft",
    from: 30,
    to: 32,
    cancelledBy: Canceller.guest,
    daysAgo: 3,
  },
  {
    guest: "guest",
    listing: "gracaTerrace",
    from: 12,
    to: 14,
    cancelledBy: Canceller.host,
    reason: "The terrace doors need an earlier repair than planned.",
    daysAgo: 2,
  },
  {
    guest: "julian",
    listing: "powisleApartment",
    from: 21,
    to: 24,
    cancelledBy: Canceller.guest,
    daysAgo: 1,
  },
];

export const expiredStays: Array<Stay & { daysAgo: number }> = [
  { guest: "guest", listing: "pragaWorkshop", from: 19, to: 21, daysAgo: 2 },
  { guest: "leila", listing: "harbourLoft", from: 34, to: 36, daysAgo: 1 },
  { guest: "noa", listing: "wellingtonFlat", from: 16, to: 18, daysAgo: 3 },
];

// Some ranges are only partially occupied. Every waiter is blocked by somebody else's stay.
export const waitlist: Array<
  Omit<Stay, "guest" | "nonRefundable"> & { user: UserKey }
> = [
  { user: "guest", listing: "pinesCottage", from: 20, to: 23 },
  { user: "guest", listing: "farmhouse", from: 14, to: 17 },
  { user: "guest", listing: "treeLineCabin", from: 25, to: 28 },
  { user: "sam", listing: "harbourLoft", from: 10, to: 14 },
  { user: "alex", listing: "vineyardCottage", from: 32, to: 35 },
  { user: "leila", listing: "harbourLoft", from: 33, to: 36 },
  { user: "hana", listing: "alfamaCourtyard", from: 9, to: 12 },
  { user: "freya", listing: "belemHouse", from: 26, to: 30 },
  { user: "guest", listing: "westEndFlat", from: 23, to: 26 },
  { user: "devon", listing: "pragaWorkshop", from: 16, to: 18 },
  { user: "julian", listing: "pragaWorkshop", from: 28, to: 31 },
  { user: "leo", listing: "oldTownWarsaw", from: 17, to: 20 },
  { user: "kasia", listing: "kyotoTownhouse", from: 38, to: 41 },
];

const { GUEST, HOST } = ConversationSide;

export const conversations: Array<{
  guest: UserKey;
  listing: ListingKey;
  unreadFor?: ConversationSide;
  messages: Array<{ sender: ConversationSide; body: string }>;
}> = [
  {
    guest: "guest",
    listing: "harbourLoft",
    messages: [
      { sender: GUEST, body: "Hi! Is early check-in possible?" },
      {
        sender: HOST,
        body: "Usually from noon — I will confirm the day before.",
      },
    ],
  },
  {
    guest: "guest",
    listing: "marketStudio",
    unreadFor: HOST,
    messages: [{ sender: GUEST, body: "Is there a place to leave bicycles?" }],
  },
  {
    guest: "guest",
    listing: "pragaWorkshop",
    unreadFor: GUEST,
    messages: [
      {
        sender: GUEST,
        body: "Is the long worktable big enough for two people with laptops?",
      },
      {
        sender: HOST,
        body: "Yes, and there is a socket at either end. I can leave two desk lamps out for you.",
      },
      { sender: GUEST, body: "Two lamps would be great. Thanks for offering." },
      {
        sender: HOST,
        body: "Done. The Wi-Fi details are on the card by the kettle.",
      },
    ],
  },
  {
    guest: "freya",
    listing: "harbourLoft",
    messages: [
      { sender: GUEST, body: "Does the kitchen have a coffee maker?" },
      {
        sender: HOST,
        body: "There is a stovetop moka pot and a small French press.",
      },
      { sender: GUEST, body: "Perfect, I will bring ground coffee." },
    ],
  },
  {
    guest: "leila",
    listing: "belemHouse",
    unreadFor: HOST,
    messages: [
      {
        sender: GUEST,
        body: "Could you leave the travel cot in the smaller bedroom?",
      },
      {
        sender: HOST,
        body: "Happy to. Would you prefer it downstairs to avoid the steps?",
      },
      { sender: GUEST, body: "Downstairs would be ideal, thank you." },
    ],
  },
  {
    guest: "sam",
    listing: "treeLineCabin",
    messages: [
      {
        sender: GUEST,
        body: "Can a small car get up the last stretch of road?",
      },
      {
        sender: HOST,
        body: "Yes, it is gravel and the steep part is short. Use the pull-in beside the wood store to turn.",
      },
    ],
  },
  {
    guest: "kasia",
    listing: "westEndFlat",
    unreadFor: GUEST,
    messages: [
      {
        sender: GUEST,
        body: "Our flight comes in late. Can we collect the keys after ten?",
      },
      {
        sender: HOST,
        body: "Yes. I will send the lockbox details on your arrival day.",
      },
    ],
  },
  {
    guest: "hana",
    listing: "powisleApartment",
    unreadFor: HOST,
    messages: [
      {
        sender: GUEST,
        body: "Is there a lift from the street level to the flat?",
      },
    ],
  },
  {
    guest: "noa",
    listing: "kyotoTownhouse",
    messages: [
      {
        sender: GUEST,
        body: "Which room has the fewest steps from the entrance?",
      },
      {
        sender: HOST,
        body: "The garden room is on the ground floor. There is one raised step inside the entrance.",
      },
    ],
  },
  {
    guest: "leo",
    listing: "wellingtonFlat",
    unreadFor: GUEST,
    messages: [
      {
        sender: GUEST,
        body: "Is there a way up to the flat without taking the waterfront steps?",
      },
      {
        sender: HOST,
        body: "Approach from the uphill street. There are only seven steps from there to the deck.",
      },
    ],
  },
];

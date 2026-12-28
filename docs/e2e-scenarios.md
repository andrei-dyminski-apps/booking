# Frontend e2e scenarios

The scenarios of the browser suite of phase 11 (`docs/plan.md`), by priority. Each one is
written as a goal a visitor sets out to reach, and what they do and see on the way; how the
suite makes it possible is the plan's and the code's business.

Every scenario listed here is in the suite, and a tick means it is written and green. Only
the main path of each is listed: its edge cases are proven by the API's e2e specs, the
contract's Vitest suite and the frontend's own specs, so none of them belongs here.

## Rules every scenario follows

- **It arranges what it needs itself** — its own listing and stay, and its own account
  whenever it changes the account — and relies on nothing another test left behind. A retry
  starts from the same place as the first attempt.
- **The demo accounts are only signed in to.** They are shared, so a scenario never changes
  one, and what it compares — a count of notices, of unread messages — is compared with what
  it was before the scenario's own step, never with a fixed number. A scenario that registers
  or blocks an account uses one it registered itself, new on every attempt. On the live
  deployment, where an account can never be deleted, the demo accounts are its visitors'
  and none is registered: a scenario there is the suite's own guest and host, and what it
  compares is new on every attempt, since those two keep every earlier run's history.
- **Two people at once are two browsers**, each signed in as a different user.
- **Money goes through the pages.** State a scenario should not click its way to is
  arranged beforehand; a payment never is.

## How to read a scenario

- **Runs on** — **every target** is the hermetic stack, real Stripe on the local stack and
  the live deployment; **hermetic only** is the hermetic stack alone, because what the
  scenario needs cannot exist on the deployment (an account registered there leaves its row
  behind even once deleted, the admin is not the suite's to use, a second guest is not among the two accounts
  the suite has there) or what it proves the hermetic run proves already; **real Stripe
  only** is the local stack with Stripe's side real, because what the scenario proves is
  that Stripe accepts what the application sends.
- **In the suite** the mark is a tag on the test: `@every-target`, `@real-stripe-only`, or
  none for hermetic only (`apps/web/e2e/target.ts`).
- **Cost** — a note for planning the work, not for reading the goal: **cheap** is plain pages
  and forms; **medium** needs a second browser context or state arranged beforehand;
  **expensive** needs the payment or a queue.

## Priority 1 — the application does not work without these

- [x] **Register.** A new visitor requests a sign-up link, opens it from Mailpit, chooses their name and password, and lands on their profile with a confirmed email. _Hermetic only. Medium._
- [x] **Change credentials and recover a password.** A member changes their password in the profile, stays signed in and receives a notice in Mailpit. They confirm a new email address and receive a notice at the prior address. They then recover their password and sign in with their new address and password. _Hermetic only. Medium._
- [x] **Sign in and out.** A demo account signs in, sees its details and reads account dates in the visitor's time zone. Its password change is refused on the local targets, where the test signs in to the seeded account. After sign-out, the account's pages require sign-in. _Every target. Cheap._
- [x] **Demo host and admin sign-in.** From the home page, the host signs in to the
      dashboard and the admin signs in to the payments screen using the prefilled forms.
      _Hermetic only. Cheap._
- [x] **Protected page.** An anonymous visitor opening a page behind the session is sent to
      the sign-in page and, once signed in, arrives on the page they asked for.
      _Every target. Cheap._
- [x] **Browsing without an account.** A visitor who has not signed in reads a listing — its
      description, price and availability calendar — and, wanting to book or to write to the
      host, is offered to sign in, and once signed in arrives back on that listing.
      _Every target. Cheap._
- [x] **A stay from the home page.** A host saves a new listing, and a visitor who has not
      signed in finds it among the three newest stays on the home page and opens it from
      there. _Hermetic only. Cheap._
- [x] **How it is built.** From a tile of the home page a visitor lands on the section of
      `/readme` it is about, and moves to another one through the page's contents. From the
      menu's "Under the hood" they reach the same page and follow one of its fifteen tiles.
      _Hermetic only. Cheap._
- [x] **Catalogue and search.** Starting from the home page, a visitor opens the filters
      straight from the header's "Find a stay", filters and orders the stays; the list
      changes and survives a reload and a shared link. "Show more stays" appends to the
      list. After opening a listing, Back restores the list and scroll position. Changing
      the sort starts the new list from its first page. _Every target. Cheap._
- [x] **Searching by dates and guests.** A visitor asks the catalogue for their dates and
      party size; a listing whose nights are taken and one too small for the party are not
      on the list, and one that fits is. _Hermetic only: the taken nights are another
      guest's hold, by a guest the scenario registers. Medium, and a new catalogue URL
      each, against the cached reads' shared budget._
- [x] **A map area in a link.** A visitor opens a catalogue link carrying a map area on a
      stack without a maps key: no map is drawn, the list holds only what lies inside the
      area, and its "Map area" chip takes it off. The map itself needs Google, which the
      hermetic stack cannot stand in for, so it is checked by hand with a real key.
      _Hermetic only. Cheap._
- [x] **Booking and payment.** A guest opens a listing, reads its description, price and
      availability calendar, picks dates, sees the quote, holds the stay, sees the countdown,
      pays, and lands on a confirmed stay. Finding a listing is the catalogue's scenario.
      The centrepiece. _Every target. Expensive._
- [x] **My bookings.** A guest who has booked finds the stay among their bookings with its
      status and amount, and opens it. _Every target. Medium: the stay is arranged beforehand,
      and paid through the pages._
- [x] **Getting around.** A visitor reaches the pages their role uses — a guest's bookings,
      messages, notifications, waitlist and profile; a host's dashboard; the admin's
      listings, users and payments — from the menu alone, without typing an address, and
      the guest signs out from it: the sidebar on desktop, the menu sheet on a phone, where
      it is walked once more together with the catalogue up to a listing's page. _Every
      target on desktop for the guest's and the host's pages, hermetic only for the
      admin's; the phone run is hermetic only. Cheap._

## Priority 2 — the main functions of each role

- [x] **Guest: choosing a rate.** On a listing that offers both, a guest sees the flexible
      and the non-refundable rate side by side, with the cancellation terms and what each
      costs; picking one changes the quote, and the stay they book keeps that rate and its
      terms. _Every target. Medium: the listing is arranged beforehand._
- [x] **Guest: cancelling a paid stay.** The dialog states the refund; the stay then shows
      the same figure, first as on its way and then as refunded. _Every target. Expensive:
      the refund is asynchronous._
- [x] **Host: managing listings.** A host creates a listing with its city and country,
      finds it in the catalogue by them, edits it, deletes it; the catalogue shows each
      change. _Every target. Medium._
- [x] **Host: the photos of a listing.** A host adds two photos to a listing, puts the second
      one first; a stranger opens them on the listing and turns them round. The host removes
      the other, and the stranger sees the one that is left. _Hermetic only: the deployment's bucket is not the suite's to fill.
      Medium: the listing is arranged beforehand._
- [x] **Host: a listing edited by two.** A host has a listing's edit page open while the
      admin renames the listing. The host reorders its photos, then saves the form as it was
      opened; they are told the listing has changed, and the new name stays. _Hermetic only:
      it needs the admin. Medium: a second browser, the listing is arranged beforehand._
- [x] **Host: a guest's stay.** A guest pays for a stay on the host's listing; the host, in
      another browser, finds it on their calendar and among their bookings. _Every target.
      Expensive._
- [x] **Host: cancelling a guest's stay.** The host cancels a paid stay; the dialog states
      the refund and the guest's stay then shows the same figure. The same scenario goes on
      to the fee the host owes for it ("Admin: waiving a host's fee"). _Hermetic only: the
      API already proves the rules. Expensive._
- [x] **Host: prices by date and weekday.** A host sets a weekday price and a price for
      particular dates on their listing; the settings are kept after a reload, and a guest
      picking those nights sees the quote follow them. _Every target. Medium._
- [x] **Messages.** A guest writes to the host from the listing page; the host, in another
      browser, sees the message arrive without reloading and replies; the guest sees the
      reply. _Every target. Medium._
- [x] **Earlier messages.** A guest loads older messages in the same thread and stays
      at the message they were reading. _Hermetic only. Cheap._
- [x] **Admin pagination.** An admin opens a page by its link, goes to the previous
      page with the same filters, and returns to their place after opening a listing.
      _Hermetic only. Cheap._

## Priority 3 — secondary functions

- [x] **Notifications.** A guest books a host's listing; the host's bell counts the notices
      of the hold and its payment, the notifications page lists them, and marking all read
      clears the count. A message is not a notice — it has the unread count beside Messages,
      which the messages scenario covers. _Every target. Expensive: the notices come of a
      payment._
- [x] **Following a notice.** A host opens a notice of a guest's payment from the bell,
      finds the paid stay among the bookings for that listing, and opens its details.
      _Every target. Expensive: the notice comes of a payment._
- [x] **Waitlist.** A guest wanting dates that someone else holds joins the waitlist for
      them, sees it on their waitlist page, and leaves it. _Hermetic only: the second guest
      who holds the dates is registered by the scenario, and the deployment has none.
      Medium._
- [x] **Dates becoming free.** The guest holding the dates cancels the hold before paying;
      the waiting guest is told the dates are free, follows the notice to the listing and
      books them. _Hermetic only, as the waitlist. Expensive: the waiting guest pays._
- [x] **Ending a stay early.** The refund is stated before the guest confirms, and the stay
      then shows the end and the same figure. _Every target. Expensive: needs a stay that
      has begun._
- [x] **Reviews.** After a stay that is over, the guest reviews the listing; the review shows
      on the listing, and the stay is marked reviewed among the guest's bookings. _Every
      target. Expensive: needs a stay that is over, which only an early end produces._
- [x] **Host: reviewing a guest.** After a stay that is over, the host reviews the guest; the
      guest finds it, as reviews of them, from their profile, and the host finds the guest's
      reviews from the stay. _Every target. Expensive: needs a stay that is over._
- [x] **Role gates.** A guest opening the admin pages or the edit page of a host's listing is
      turned away and sees none of their content — every user has a dashboard of their own,
      so a host's is reached through their listing. The one scenario that is a refusal: what
      a browser adds to the API's own check is that the page never flashes content it should
      not show.
      _Every target. Cheap._
- [x] **A broken link.** A visitor who opens an address that does not exist sees a not-found
      page and gets back to the catalogue from it. _Every target. Cheap._
- [x] **Deleting an account.** A member with nothing open deletes their account from the end
      of their profile, typing the password to confirm; they land signed out on the home page,
      told it worked, and the address and password no longer sign in. _Hermetic only: the
      account is registered by the scenario, and a deleted one still leaves its row behind on
      the deployment. Cheap._

## Priority 4 — admin and extra screens

- [x] **Admin: blocking a user.** The admin finds a user the test registered itself through
      the users list and its filter, opens their page and blocks them, who can then no longer
      sign in. _Hermetic only. Medium._
- [x] **Admin: unblocking a user.** The admin unblocks a user blocked before, who can then
      sign in again; it is the end of the blocking scenario. _Hermetic only. Cheap: follows
      the blocking._
- [x] **Admin: waiving a host's fee.** A host who cancelled a paid stay finds the
      cancellation fee owed among their payouts; the admin opens it from the host's page,
      waives it with a reason, and the balance and its status follow on both sides; it is
      the end of the host's cancelling scenario. _Hermetic only. Expensive: the fee comes
      of a paid stay._
- [x] **Admin: removing a review.** The admin deletes a guest's review of a listing; it is
      gone from the listing, and the listing's rating follows. _Hermetic only. Expensive:
      needs a stay that is over._
- [x] **Admin: editing a listing.** The admin finds a listing in the admin's listings list,
      changes it, and the catalogue shows the change. _Hermetic only. Medium._
- [x] **Admin: a photo for a host's listing.** The admin adds a photo to a listing on its edit
      page and sees it become ready without a reload, though the news of it goes to the
      listing's host; a stranger's search then shows it on the card. _Hermetic only, as the host's photos. Cheap: the listing is arranged
      beforehand._
- [x] **Admin: a partial refund.** The admin finds a paid stay through its listing — the
      admin's list of listings, then the stays taken against it — and refunds part of it; the
      amounts shown follow, on the admin's page and the guest's. The payments list holds
      only what the money paths set aside, never a stay paid as it should be. _Hermetic
      only. Expensive; the API already proves the rules._
- [x] **Payouts.** A host who has not set up payouts is told so on their dashboard; they open
      the payouts page, pick the country of their payout account and are handed over to
      Stripe's own onboarding; what is inside it is Stripe's, not tested. _Real Stripe only:
      the account is opened with Stripe. Cheap._

- [x] **Push preferences.** A member opens "Push notifications" on their profile, mutes a
      group, sets quiet hours on their browser's clock and an hourly limit, and finds all
      three kept after a reload. Whether a push then waits or is dropped is the API's e2e
      specs'. _Hermetic only. Cheap._
- [x] **Offline.** A visitor whose connection drops while browsing reloads the page and is
      shown the site's own offline page instead of the browser's error; once the
      connection is back, "Try again" brings the page back. _Hermetic only. Cheap._

## Cross-cutting

- [x] **No errors, no accessibility violations.** Every page any scenario visits opens with
      no console error and no failed request, and passes an automated accessibility check
      that fails on serious and critical violations. A response a scenario expects — a
      not-found page, a redirect to sign-in, a refusal of a role — is declared by the test
      that provokes it and is not a failure. It is a rule of the suite rather than a
      scenario, and it overlaps the phase 8 audit.

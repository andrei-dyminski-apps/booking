import { Suspense } from "react";
import { parseISO } from "date-fns";
import { UsersIcon } from "lucide-react";
import { earliestToday, Role, stayDay, weekdaySchema } from "@repo/contracts";
import { Badge } from "@repo/ui/components/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@repo/ui/components/card";
import { Separator } from "@repo/ui/components/separator";
import {
  CancellationTerms,
  CANCELLATION_POLICY_LABELS,
  sharePercent,
} from "#entities/booking";
import { ListingPlace } from "#entities/listing";
import { currentUser, listingsApi } from "#shared/api";
import {
  availabilityTag,
  googleMapsApiKey,
  HOLD_SWEEP_REVALIDATE,
  ROUTES,
} from "#shared/config";
import {
  addDays,
  formatMoney,
  countOf,
  orNotFound,
  requireId,
  WEEKDAY_NAMES,
} from "#shared/lib";
import { BackLink, ButtonLink, JsonLd } from "#shared/ui";
import { readListing } from "../api/read-listing";
import { readListingReviews } from "../api/read-listing-reviews";
import { listingJsonLd } from "../lib/listing-json-ld";
import { buildMonths } from "../lib/months";
import { AskHost, AskHostCard, AskHostSkeleton } from "./ask-host";
import { AvailabilityCalendar } from "./availability-calendar";
import { BookingForm } from "./booking-form";
import { ListingArea } from "./listing-area";
import { ListingGallery } from "./listing-gallery";
import { ListingReviews } from "./listing-reviews";

/**
 * Three months is what the calendar draws, and the window has to reach the end of the
 * third one from whichever day of the first it starts on. The widest run of three
 * consecutive months is 92 days (Jul + Aug + Sep), and starting later in the month only
 * pushes the window further out, so 92 covers every case — the days before today that it
 * leaves out are drawn as past rather than as free.
 *
 * The API caps the width of a window it will answer about, and this is well inside it.
 */
const CALENDAR_MONTHS = 3;
const CALENDAR_DAYS = 92;

/**
 * The window is asked for before the listing is read, so before its today is known — it
 * opens at the earliest today of any zone and runs two days past the calendar, since the
 * listing's today is between a day behind UTC and a day ahead of it. Every night the
 * calendar draws is inside it, whichever zone the listing is in.
 */
const WINDOW_DAYS = CALENDAR_DAYS + 2;

/** How many reviews the listing's screen draws under the summary of all of them. */
const REVIEWS_SHOWN = 10;

export const ListingPage = async ({ params }: PageProps<"/listings/[id]">) => {
  const id = requireId((await params).id);
  const from = earliestToday();
  const now = new Date().toISOString();

  // Both listing reads are public, cached under their own URL and tagged separately,
  // because the writes that change them are different: editing a listing does not change
  // who has booked it, and booking it does not touch the row. The availability carries a
  // lifetime as well — a hold lapses on a timer rather than on a mutation.
  //
  // The session is asked for beside them rather than after them: it is the third request
  // this page makes and none of the three needs an answer from the other two, so waiting
  // for the row before asking who is reading it was a round trip spent on nothing. It
  // stays outside the cached pair, and it must — a session attached to a cached request
  // would be handed to whoever asks for the same URL next.
  //
  // The reviews are the third public read, tagged on their own for the same reason, and
  // they sit outside `orNotFound`: a failure of theirs is drawn as a notice in their
  // place rather than taking the page down — see `readListingReviews`.
  const [[listing, availability], reviews, viewer] = await Promise.all([
    orNotFound(
      Promise.all([
        readListing(id),
        listingsApi.availability(
          id,
          { from, to: addDays(from, WINDOW_DAYS) },
          {
            next: {
              revalidate: HOLD_SWEEP_REVALIDATE,
              tags: [availabilityTag(id)],
            },
          },
        ),
      ]),
    ),
    readListingReviews(id, REVIEWS_SHOWN),
    currentUser(),
  ]);

  // The first night this listing still sells: its own today, not the UTC one — a night
  // already over where it is, or tonight there while UTC is on tomorrow. The calendar draws
  // the days before it as past, and the form starts at it; the API checks the same day.
  const listingToday = stayDay(listing, parseISO(now));
  const mapsKey = googleMapsApiKey();

  // The days of the week priced differently from the default, in the order of the week.
  const weekdayPrices = weekdaySchema.options.flatMap((weekday) => {
    const price = listing.pricing.weekdays[weekday];

    return price === undefined ? [] : [{ weekday, price }];
  });
  // The read starts at the earliest today of any zone, so it can hold a night already over
  // where this listing is; the count is of the nights it still sells.
  const pricedDates = listing.pricing.dates.filter(
    ({ date }) => date >= listingToday,
  ).length;

  return (
    <div className="flex flex-col gap-8">
      <JsonLd data={listingJsonLd(listing, reviews?.summary ?? null)} />

      <div className="flex flex-col gap-4">
        <BackLink href={ROUTES.catalogue}>All stays</BackLink>

        <div className="flex flex-col gap-3">
          <h1 className="text-3xl font-semibold tracking-tight text-balance">
            {listing.title}
          </h1>
          <ListingPlace listing={listing} />
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="h-6">
              {formatMoney(listing.pricePerNightCents)} a night
            </Badge>
            <Badge variant="outline" className="h-6">
              <UsersIcon />
              Sleeps {listing.capacity}
            </Badge>
            <Badge variant="outline" className="h-6">
              {CANCELLATION_POLICY_LABELS[listing.cancellationPolicy]}{" "}
              cancellation
            </Badge>
          </div>
          {(weekdayPrices.length > 0 || pricedDates > 0) && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              {weekdayPrices.map(({ weekday, price }) => (
                <Badge key={weekday} variant="outline" className="h-6">
                  {WEEKDAY_NAMES[weekday]} {formatMoney(price)}
                </Badge>
              ))}
              {pricedDates > 0 && (
                <span>
                  {countOf(pricedDates, "date")} priced on their own — the form
                  below counts every night.
                </span>
              )}
            </div>
          )}
          <p className="max-w-2xl text-sm text-muted-foreground">
            {listing.description}
          </p>
        </div>

        {listing.photos.length > 0 && (
          <ListingGallery title={listing.title} photos={listing.photos} />
        )}
      </div>

      <Separator />

      <div className="flex flex-col gap-8">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="text-lg font-semibold tracking-tight">
              Availability
            </h2>
            <p className="text-sm text-muted-foreground">
              The nights already held or booked, for the next three months.
            </p>
          </div>

          <AvailabilityCalendar
            months={buildMonths(
              listingToday,
              CALENDAR_MONTHS,
              availability.booked,
              listingToday,
            )}
          />
        </div>

        {/* Sticky beside a calendar somebody is reading: the form is what they are
            reading it for, and scrolling past it to find the dates again is the one
            thing this screen can spare them. */}
        <Card className="lg:sticky lg:top-20">
          <CardHeader>
            <CardTitle>Book this listing</CardTitle>
            <CardDescription>
              The nights are yours once the hold goes through. Until then
              somebody else can still take them.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {viewer === null ? (
              <ButtonLink
                href={`${ROUTES.login}?next=${encodeURIComponent(ROUTES.listing(id))}`}
                className="w-full"
              >
                Sign in to book
              </ButtonLink>
            ) : viewer.role === Role.ADMIN ? (
              // The API says the same thing with `@Roles(Role.USER)` on the route: an
              // admin moderating the site is not also a guest.
              <p className="text-sm text-muted-foreground">
                Stays are booked by guests. This account moderates the site
                instead.
              </p>
            ) : viewer.id === listing.ownerId ? (
              // Any user may book and host, but not both on one listing: the API answers
              // a booking of one's own listing with a `403`.
              <div className="flex flex-col gap-3">
                <p className="text-sm text-muted-foreground">
                  This is your listing. Guests book it here; its stays are under
                  Hosting.
                </p>
                <ButtonLink
                  href={ROUTES.editListing(listing.id)}
                  variant="outline"
                  className="w-full"
                >
                  Edit the listing
                </ButtonLink>
              </div>
            ) : (
              <BookingForm
                listingId={listing.id}
                prices={listing}
                earliest={listingToday}
                booked={availability.booked}
                policy={listing.cancellationPolicy}
                // The two fields alone: a client component's props are serialized whole.
                checkIn={{
                  timeZone: listing.timeZone,
                  checkInTime: listing.checkInTime,
                }}
                discountBps={listing.nonRefundableDiscountBps}
                listingUpdatedAt={listing.updatedAt}
                now={now}
              />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Cancellation</CardTitle>
            <CardDescription>
              Chosen by the host and fixed on a stay the moment it is booked: a
              later change of the policy does not change a stay already taken.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <CancellationTerms
              policy={listing.cancellationPolicy}
              checkIn={listing}
            />
            {listing.nonRefundableDiscountBps !== null && (
              <p className="mt-3 text-sm text-muted-foreground">
                Or book at the non-refundable rate,{" "}
                {sharePercent(listing.nonRefundableDiscountBps)} off: cancelling
                then refunds nothing, though a cancellation by the host still
                refunds in full.
              </p>
            )}
          </CardContent>
        </Card>

        {/* With no key nothing is drawn: the place is named under the title already. */}
        {mapsKey !== null && (
          <ListingArea apiKey={mapsKey} location={listing.location} />
        )}

        {/* Only a guest writes first — `POST /conversations` is `@Roles(Role.USER)` — so
            nobody else is offered a box the API would refuse. The listing's own owner is
            every thread's host here, and an admin is a side of none. */}
        {viewer === null ? (
          <AskHostCard>
            <ButtonLink
              href={`${ROUTES.login}?next=${encodeURIComponent(ROUTES.listing(id))}`}
              variant="outline"
              className="w-full"
            >
              Sign in to ask
            </ButtonLink>
          </AskHostCard>
        ) : (
          viewer.role !== Role.ADMIN &&
          viewer.id !== listing.ownerId && (
            <Suspense fallback={<AskHostSkeleton />}>
              <AskHost listingId={listing.id} />
            </Suspense>
          )
        )}

        <Separator />

        <ListingReviews
          listingId={listing.id}
          page={reviews}
          moderating={viewer?.role === Role.ADMIN}
        />
      </div>
    </div>
  );
};

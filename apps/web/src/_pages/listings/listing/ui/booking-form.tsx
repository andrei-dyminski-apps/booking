"use client";

import { useMemo, useState } from "react";
import {
  BookingRate,
  type BookedRange,
  type CancellationPolicy,
  type CreateBookingInput,
  type PricedListing,
} from "@repo/contracts";
import {
  FieldDescription,
  FieldError,
  FieldGroup,
} from "@repo/ui/components/field";
import { Input } from "@repo/ui/components/input";
import { deferSchema, isDay, useActionForm } from "#shared/lib";
import { FormField } from "#shared/ui";
import { createBookingAction } from "../api/create-booking-action";
import { joinWaitlistAction } from "../api/join-waitlist-action";
import { callsForWaitlist } from "../lib/months";
import { offeredRate } from "../lib/stay-rates";
import { BookingSubmit } from "./booking-submit";
import { CancellationQuote } from "./cancellation-quote";
import { RateChoice } from "./rate-choice";
import { StayQuote } from "./stay-quote";

/**
 * The form phase 4's locking transaction has been waiting for: this is the only thing on
 * this site that creates a booking. The hold it takes keeps the nights for fifteen minutes,
 * and the action sends the guest on to the stay's own page to pay for it.
 *
 * The price is worked out beside the submit as the dates change (`StayQuote`), by the rule
 * the payment charges by too. Nothing about it is sent: the API quotes the stay off the
 * listing's prices, which is why `createBookingSchema` has no amount on it at all. A listing
 * with a non-refundable rate offers both rates with their totals (`RateChoice`), and the
 * rate is the one thing about the money the form does send. What a cancellation of those
 * dates would give back at the chosen rate is dated under them (`CancellationQuote`).
 *
 * `createBookingSchema` is also what refuses a check-out before the check-in and a stay in
 * the past, here as well as in the action — here with the listing's own today beside it
 * (`createBookingSchemaIn`), since the form knows where the listing is and the action is
 * handed nothing it could trust about that; the API checks the same day. `listingId` is one
 * of its fields, so the form is handed it as a bound value rather than as a box — it is what
 * the schema needs to parse at all, and the action ignores what arrives and uses the id the
 * page bound to it.
 *
 * Dates the calendar draws as taken are not refused here: the form offers the waitlist for
 * them instead of a hold, and submits to that action. Which of the two is decided off the
 * values being sent, so the button and the submit cannot disagree. The calendar is a
 * moment old, and both actions read it again on a `409` — the form then flips to whichever
 * of the two the nights now call for. The calendar covers a window, so a refused hold is
 * also remembered here: nights past the window would otherwise be offered as a hold again
 * and again, and never the waitlist.
 */
export const BookingForm = ({
  listingId,
  prices,
  earliest,
  booked,
  policy,
  checkIn,
  discountBps,
  listingUpdatedAt,
  now,
}: {
  listingId: string;
  /** The default price and the exceptions to it, off the listing being booked. */
  prices: PricedListing;
  /**
   * The listing's today, from the server — the first night it still sells, which UTC's
   * today is not (`isCheckInDayPast`).
   */
  earliest: string;
  /** The nights the calendar draws as taken — what decides between a hold and the waitlist. */
  booked: readonly BookedRange[];
  /** The listing's cancellation policy, which the hold copies when it is taken. */
  policy: CancellationPolicy;
  /** The listing's time zone and check-in time, which the hold copies with the policy. */
  checkIn: { timeZone: string; checkInTime: string };
  /** The listing's non-refundable discount, or `null` when it offers no such rate. */
  discountBps: number | null;
  /**
   * The version of the listing this render read — its prices and its policy. The action
   * sends it as the one the guest was shown, and the API refuses the hold if the listing
   * has been saved since.
   */
  listingUpdatedAt: string;
  /** The server's clock at the render — what the grace period of the quote counts from. */
  now: string;
}) => {
  const [refused, setRefused] = useState<BookedRange | null>(null);
  const { timeZone } = checkIn;
  const schema = useMemo(
    () =>
      deferSchema(async () => {
        const { createBookingSchemaIn } = await import("../model/form-schemas");

        return createBookingSchemaIn({ timeZone });
      }),
    [timeZone],
  );
  const { form, submit, pending, message } = useActionForm<CreateBookingInput>({
    action: async (state, values) => {
      const waits = callsForWaitlist(values.from, values.to, booked, refused);
      const answer = waits
        ? await joinWaitlistAction(listingId, state, values)
        : await createBookingAction(listingId, listingUpdatedAt, state, {
            ...values,
            rate: offeredRate(values.rate, discountBps, waits),
          });

      if (answer.stale) {
        setRefused(waits ? null : { from: values.from, to: values.to });
      }

      return answer;
    },
    schema,
    defaultValues: { from: "", to: "", rate: BookingRate.STANDARD },
    bound: { listingId },
  });

  // The check-out box starts where the check-in does, so the form redraws on this one date;
  // the quote watches both on its own.
  const from = form.watch("from");

  return (
    // `method` is what a page with no scripts falls back to — see `register-form.tsx`.
    // `noValidate` is the usual reason: the browser's own validation would preempt the
    // contract with messages of its own.
    <form method="post" onSubmit={submit} onFocus={schema.preload} noValidate>
      <FieldGroup>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <FormField form={form} name="from" label="Check in">
            {(control) => (
              <Input
                {...control}
                type="date"
                size="lg"
                min={earliest}
                disabled={pending}
              />
            )}
          </FormField>

          <FormField
            form={form}
            name="to"
            label="Check out"
            description="Check-out is not a night: a stay from the 2nd to the 5th is three of them."
          >
            {(control) => (
              <Input
                {...control}
                type="date"
                size="lg"
                min={isDay(from) ? from : earliest}
                disabled={pending}
              />
            )}
          </FormField>

          <div className="flex flex-col gap-4 lg:pt-6.5">
            <BookingSubmit
              control={form.control}
              prices={prices}
              discountBps={discountBps}
              booked={booked}
              refused={refused}
              pending={pending}
            />

            <StayQuote
              control={form.control}
              prices={prices}
              discountBps={discountBps}
              booked={booked}
              refused={refused}
            />
          </div>
        </div>

        {discountBps !== null && (
          <RateChoice
            control={form.control}
            prices={prices}
            discountBps={discountBps}
            booked={booked}
            refused={refused}
          />
        )}

        <CancellationQuote
          control={form.control}
          policy={policy}
          checkIn={checkIn}
          discountBps={discountBps}
          booked={booked}
          refused={refused}
          now={now}
        />

        {message !== null && <FieldError>{message}</FieldError>}

        <FieldDescription>
          A hold keeps the nights for fifteen minutes while you pay for them on
          the next page; unpaid, they go back on offer. Nights somebody else
          holds can be waited for instead: you are told when they come free, and
          the first to book takes them.
        </FieldDescription>
      </FieldGroup>
    </form>
  );
};

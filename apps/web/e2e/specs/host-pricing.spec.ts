import { tz } from "@date-fns/tz";
import { addDays, format, parseISO } from "date-fns";
import { GUEST } from "../support/demo";
import { expect, test } from "../support/fixtures";
import {
  openListing,
  signInThroughForm,
  signInToListing,
} from "../support/session";
import { dayIn, pickDates } from "../support/stay";
import { EVERY_TARGET } from "../target";

test(
  "a host saves weekday and date prices, and a guest sees them in the quote",
  { tag: EVERY_TARGET },
  async ({ page, pages, arrange, another }) => {
    const listing = await arrange.listing({ pricePerNightCents: 10_000 });
    const utc = { in: tz("UTC") };
    const from = dayIn(listing.timeZone, 35);
    const checkIn = parseISO(from, utc);
    const specialCheckIn = addDays(checkIn, 7, utc);
    const special = format(specialCheckIn, "yyyy-MM-dd", utc);
    const weekday = format(checkIn, "EEEE", utc);
    const regularNight = {
      from,
      to: format(addDays(checkIn, 1, utc), "yyyy-MM-dd", utc),
    };

    // Visit before the edit so the original rates are already in the public cache.
    const guest = await another();
    await signInToListing(guest, pages, GUEST, listing);
    await pickDates(guest, { ...regularNight, total: "$100.00" });
    await pages.check(guest);

    const edit = `/dashboard/listings/${listing.id}`;
    await page.goto(`/login?next=${edit}`);
    await pages.check();
    await signInThroughForm(page, await arrange.host());

    const weekdayPrice = page.getByRole("spinbutton", { name: weekday });
    await expect(weekdayPrice).toBeVisible();
    await weekdayPrice.fill("125");
    await page.getByRole("button", { name: "Add a date" }).click();
    const date = page.getByLabel("Date", { exact: true });
    const datePrice = page.getByRole("spinbutton", {
      name: "Price",
      exact: true,
    });
    await date.fill(special);
    await datePrice.fill("185");
    await pages.check();
    await page.getByRole("button", { name: "Save changes" }).click();

    await expect(page).toHaveURL("/dashboard");
    await expect(page.getByText(listing.title, { exact: true })).toBeVisible();
    await pages.check();

    await page.goto(edit);
    await expect(weekdayPrice).toHaveValue("125.00");
    await page.reload();
    await expect(weekdayPrice).toHaveValue("125.00");
    await expect(date).toHaveValue(special);
    await expect(datePrice).toHaveValue("185.00");
    await pages.check();

    // The two nights fall on the same weekday, so the second quote needs the date override.
    await openListing(guest, pages, listing);
    await pickDates(guest, { ...regularNight, total: "$125.00" });
    await pickDates(guest, {
      from: special,
      to: format(addDays(specialCheckIn, 1, utc), "yyyy-MM-dd", utc),
      total: "$185.00",
    });
    await pages.check(guest);
  },
);

import type { Page } from "@playwright/test";
import { DEMO } from "../support/demo";
import { expect, test, type Pages } from "../support/fixtures";
import {
  openListing,
  registerThroughForm,
  signInToListing,
} from "../support/session";
import { dayIn, dayLabel, holdAndPay, pickDates } from "../support/stay";

test("a guest joins the waitlist for nights somebody else holds, finds it on their waitlist and leaves it", async ({
  page,
  pages,
  arrange,
  another,
}) => {
  const listing = await arrange.listing({ pricePerNightCents: 9_500 });
  const { entry } = await joinWaitlist(page, pages, await another(), listing);

  await entry.getByRole("button", { name: "Leave" }).click();

  await expect(entry).toHaveCount(0);
  await pages.check();
});

test("a waiting guest follows the notice of released nights and books them", async ({
  page,
  pages,
  arrange,
  another,
}) => {
  const listing = await arrange.listing({ pricePerNightCents: 9_500 });
  const holder = await another();
  const { stay } = await joinWaitlist(page, pages, holder, listing);

  await page.getByRole("button", { name: /^Notifications/ }).click();
  await page.getByRole("link", { name: "See all notifications" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Notifications" }),
  ).toBeVisible();
  await pages.check();

  await holder
    .getByRole("button", { name: "Cancel the stay", exact: true })
    .click();
  const dialog = holder.getByRole("alertdialog", { name: "Cancel this stay?" });
  await expect(dialog).toBeVisible();
  await pages.check(holder);
  await dialog.getByRole("button", { name: "Cancel the stay" }).click();
  await expect(dialog).toBeHidden();
  await expect(holder.getByText("Cancelled", { exact: true })).toBeVisible();
  await pages.check(holder);

  const notice = page
    .getByRole("main")
    .getByRole("link", { name: /^Nights you waited for are free/ })
    .filter({ hasText: listing.title });
  await expect(notice).toContainText(dayLabel(stay.from), { timeout: 15_000 });
  await expect(notice).toContainText(dayLabel(stay.to));
  await pages.check();
  await notice.click();
  await expect(page).toHaveURL(`/listings/${listing.id}`);

  await expect(
    page.getByText(`${dayLabel(stay.from)}: free`, { exact: true }),
  ).toBeAttached();
  await pages.check();
  await holdAndPay(page, pages, stay);
});

async function joinWaitlist(
  page: Page,
  pages: Pages,
  holder: Page,
  listing: { id: string; title: string; timeZone: string },
) {
  const from = dayIn(listing.timeZone, 50);
  const to = dayIn(listing.timeZone, 52);
  const stay = { from, to, total: "$190.00" };

  await registerThroughForm(holder, pages, "Kit Halvorsen");
  await openListing(holder, pages, listing);
  await pickDates(holder, stay);
  await holder.getByRole("button", { name: "Hold these dates" }).click();
  await expect(holder).toHaveURL(/\/bookings\/[0-9a-f-]{36}$/);
  await expect(holder.getByText("The nights are held until")).toBeVisible();
  await expect(
    holder.getByRole("button", { name: "Pay $190.00" }),
  ).toBeVisible();
  await pages.check(holder);

  // The calendar is a cached read the hold marked stale: the guest reloads until it shows
  // the nights taken.
  await signInToListing(page, pages, DEMO.guest, listing);
  await expect(async () => {
    await page.reload();
    await expect(
      page.getByText(`${dayLabel(from)}: booked`, { exact: true }),
    ).toBeAttached({ timeout: 1_000 });
  }).toPass({ timeout: 10_000 });

  // Taken nights are waited for rather than held.
  await pickDates(page, stay);
  await pages.check();
  await page.getByRole("button", { name: "Notify me when free" }).click();

  await expect(page).toHaveURL("/waitlist");
  await expect(
    page.getByRole("heading", { level: 1, name: "Your waitlist" }),
  ).toBeVisible();

  const entry = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("link", { name: listing.title }) });

  await expect(entry).toContainText(`${dayLabel(from)} → ${dayLabel(to)}`);
  await expect(entry).toContainText("2 nights");
  await pages.check();

  return { entry, stay };
}

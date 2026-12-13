import { randomInt } from "node:crypto";
import { expect, test } from "../support/fixtures";
import { openListing, registerThroughForm } from "../support/session";
import { dayIn, pickDates } from "../support/stay";

test("the catalogue filters out stays that are taken or too small for the party", async ({
  page,
  pages,
  arrange,
  another,
}) => {
  const dollars = randomInt(10_000, 100_000);
  const fields = { pricePerNightCents: dollars * 100, capacity: 4 };
  const available = await arrange.listing({
    ...fields,
    title: `Available at ${String(dollars)}`,
  });
  const held = await arrange.listing({
    ...fields,
    title: `Held at ${String(dollars)}`,
  });
  const small = await arrange.listing({
    ...fields,
    capacity: 2,
    title: `Small at ${String(dollars)}`,
  });
  const from = dayIn(held.timeZone, 35);
  const to = dayIn(held.timeZone, 36);
  const total = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(dollars);

  const holder = await another();
  await registerThroughForm(holder, pages, "Kit Soren");
  await openListing(holder, pages, held);
  await pickDates(holder, { from, to, total });
  await holder.getByRole("button", { name: "Hold these dates" }).click();
  await expect(holder.getByText("The nights are held until")).toBeVisible();
  await pages.check(holder);

  // The price isolates this attempt's three listings under a fresh catalogue URL.
  const price = String(dollars);
  await page.goto(`/listings?minPrice=${price}&maxPrice=${price}`);
  const stays = page.getByRole("main").getByRole("listitem");
  for (const { title } of [available, held, small]) {
    await expect(stays.getByRole("link", { name: title })).toBeVisible();
  }
  await pages.check();

  await page.getByRole("button", { name: "Filters" }).click();
  const dialog = page.getByRole("dialog", { name: "Filter the catalogue" });
  await dialog.getByLabel("Check in", { exact: true }).fill(from);
  await dialog.getByLabel("Check out", { exact: true }).fill(to);
  await dialog.getByRole("spinbutton", { name: "Guests" }).fill("4");
  await pages.check();
  await dialog.getByRole("button", { name: "Show stays" }).click();

  await expect(page).toHaveURL(new RegExp(`[?&]guests=4(?:&|$)`));
  await expect(stays).toHaveCount(1);
  await expect(
    stays.getByRole("link", { name: available.title }),
  ).toBeVisible();
  await expect(stays.getByRole("link", { name: held.title })).toHaveCount(0);
  await expect(stays.getByRole("link", { name: small.title })).toHaveCount(0);
  await pages.check();
});

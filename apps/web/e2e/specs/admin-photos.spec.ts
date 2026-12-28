import { randomInt } from "node:crypto";
import { expectInCatalogue } from "../support/catalogue";
import { DEMO } from "../support/demo";
import { expect, test } from "../support/fixtures";
import { photoOf } from "../support/photo";
import { signInThroughForm } from "../support/session";

test("the admin adds a photo to a host's listing and sees it ready without a reload, and the catalogue shows it", async ({
  page,
  pages,
  arrange,
  another,
}) => {
  const dollars = randomInt(10_000, 100_000);
  const listing = await arrange.listing({ pricePerNightCents: dollars * 100 });
  const search = `/listings?minPrice=${String(dollars)}&maxPrice=${String(dollars)}`;

  // Cached without the photo, and nobody opens the listing itself.
  const stranger = await another();
  await expectInCatalogue(stranger, pages, search, listing.title);

  await page.goto(`/login?next=/admin/listings/${listing.id}`);
  await pages.check();
  await signInThroughForm(page, DEMO.admin);

  await page
    .getByLabel(/^Add photos/)
    .setInputFiles(await photoOf(page, "blue.jpg", "#2563eb"));

  await expect(
    page.getByRole("img", { name: `Photo 1 of 1 of ${listing.title}` }),
  ).toBeVisible({ timeout: 15_000 });
  await pages.check();

  // The first load after a change may still be answered by the page before it.
  await expect(async () => {
    await stranger.reload();
    await expect(
      stranger
        .getByRole("main")
        .getByRole("listitem")
        .getByRole("presentation"),
    ).toHaveAttribute("src", /^\/photos\//, { timeout: 1_000 });
  }).toPass({ timeout: 10_000 });
  await pages.check(stranger);
});

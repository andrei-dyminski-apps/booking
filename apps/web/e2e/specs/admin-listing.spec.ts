import { randomInt } from "node:crypto";
import { expectInCatalogue } from "../support/catalogue";
import { DEMO } from "../support/demo";
import { expect, test } from "../support/fixtures";
import { signInThroughForm } from "../support/session";
import { sidebarLink } from "../support/shell";

test("the admin finds a listing in the admin's list, changes it, and the catalogue shows the change", async ({
  page,
  pages,
  arrange,
}) => {
  // A price no other listing has, so a search for it finds this one alone.
  const dollars = randomInt(2_000, 3_000);
  const listing = await arrange.listing({
    title: `Granary at $${String(dollars)}`,
    pricePerNightCents: dollars * 100,
  });
  const renamed = `Granary, as the site renamed it, at $${String(dollars)}`;
  const search = `/listings?minPrice=${String(dollars)}&maxPrice=${String(dollars)}`;

  await page.goto("/login");
  await pages.check();
  await signInThroughForm(page, DEMO.admin);
  await expect(page).toHaveURL("/profile");
  await pages.check();

  await sidebarLink(page, "Listings").click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Listings" }),
  ).toBeVisible();
  await pages.check();

  await page.getByRole("button", { name: "Filters" }).click();

  const dialog = page.getByRole("dialog", { name: "Filter the listings" });

  await dialog
    .getByRole("spinbutton", { name: "Price from" })
    .fill(String(dollars));
  await dialog
    .getByRole("spinbutton", { name: "Price to" })
    .fill(String(dollars));
  await pages.check();
  await dialog.getByRole("button", { name: "Show listings" }).click();

  await expect(dialog).toBeHidden();

  const found = page.getByRole("main").getByRole("listitem");

  await expect(found).toHaveCount(1);
  await expect(found).toContainText(listing.title);
  await pages.check();

  await found.getByRole("link", { name: "Edit", exact: true }).click();
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue(
    listing.title,
  );
  await pages.check();

  await page.getByLabel("Title", { exact: true }).fill(renamed);
  await page.getByRole("button", { name: "Save changes" }).click();

  // Back on the admin's list, which shows the new title.
  await expect(page).toHaveURL(/^[^?]*\/admin(\?|$)/);
  await expect(page.getByText(renamed, { exact: true })).toBeVisible();
  await pages.check();

  await expectInCatalogue(page, pages, search, renamed);
});

test("the admin opens a page by its link, pages back and resumes the list after opening an edit form", async ({
  page,
  pages,
  arrange,
}) => {
  const dollars = randomInt(10_000, 15_000);
  for (let index = 1; index <= 21; index += 1) {
    await arrange.listing({
      title: `Admin paging stay ${String(index)} at ${String(dollars)}`,
      pricePerNightCents: dollars * 100,
    });
  }
  const search = `/admin?minPrice=${String(dollars)}&maxPrice=${String(dollars)}`;
  await page.goto(`/login?next=${encodeURIComponent(search)}`);
  await pages.check();
  await signInThroughForm(page, DEMO.admin);
  await expect(page).toHaveURL(search);

  const rows = page.getByRole("main").getByRole("listitem");
  await expect(rows).toHaveCount(20);
  await pages.check();
  const next = await page
    .getByRole("link", { name: "Next page" })
    .getAttribute("href");
  if (next === null) throw new Error("The second page is missing");
  await page.goto(next);
  await expect(rows).toHaveCount(1);
  await pages.check();

  const previous = page.getByRole("link", { name: "Previous page" });
  await previous.click();
  await expect(rows).toHaveCount(20);
  await expect(previous).toHaveCount(0);
  await pages.check();
  const listingPage = page.url();

  const edit = rows.nth(17).getByRole("link", { name: "Edit", exact: true });
  await edit.scrollIntoViewIfNeeded();

  const scroll = () => page.evaluate(() => window.scrollY);

  const before = await scroll();
  expect(before).toBeGreaterThan(0);
  await edit.click();
  await expect(page.getByLabel("Title", { exact: true })).toBeVisible();
  await pages.check();

  await page.goBack();
  await expect(page).toHaveURL(listingPage);
  await expect(rows).toHaveCount(20);
  await expect.poll(scroll).toBeCloseTo(before, 0);
  await pages.check();
});

import { DEMO } from "../support/demo";
import { expect, test } from "../support/fixtures";
import { photoOf } from "../support/photo";
import { signInThroughForm } from "../support/session";

test("a host reorders photos while the admin renames the listing, and saving the form opened before does not undo the new name", async ({
  page,
  pages,
  arrange,
  another,
}) => {
  const listing = await arrange.listing();
  const renamed = `${listing.title.slice(0, 80)} renamed`;
  const title = page.getByLabel("Title", { exact: true });

  const photo = (place: number, of: string) =>
    page.getByRole("img", { name: `Photo ${String(place)} of 2 of ${of}` });

  await page.goto(`/login?next=/dashboard/listings/${listing.id}`);
  await pages.check();
  await signInThroughForm(page, await arrange.host());
  await page
    .getByLabel(/^Add photos/)
    .setInputFiles([
      await photoOf(page, "blue.jpg", "#2563eb"),
      await photoOf(page, "green.jpg", "#16a34a"),
    ]);
  await expect(photo(1, listing.title)).toBeVisible({ timeout: 15_000 });
  await expect(photo(2, listing.title)).toBeVisible({ timeout: 15_000 });
  await pages.check();

  const admin = await another();

  await admin.goto(`/login?next=/admin/listings/${listing.id}`);
  await pages.check(admin);
  await signInThroughForm(admin, DEMO.admin);
  await admin.getByLabel("Title", { exact: true }).fill(renamed);
  await pages.check(admin);
  await admin.getByRole("button", { name: "Save changes" }).click();
  await expect(admin).toHaveURL("/admin");
  await pages.check(admin);

  // The page is drawn again with the new name around a form that still holds the old one.
  await page.getByRole("button", { name: "Move photo 2 earlier" }).click();
  await expect(photo(1, renamed)).toBeVisible();
  await expect(title).toHaveValue(listing.title);

  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(
    page.getByText(/^The listing was changed since you opened it\./),
  ).toBeVisible();
  await pages.check();

  await page.reload();
  await expect(title).toHaveValue(renamed);
  await pages.check();
});

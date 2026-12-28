import { expect, test } from "../support/fixtures";
import { photoOf } from "../support/photo";
import { signInThroughForm } from "../support/session";

test("a host adds two photos, puts the second first and removes the other, and a stranger turns the two and then sees the one left", async ({
  page,
  pages,
  arrange,
  another,
}) => {
  const listing = await arrange.listing();
  const host = await arrange.host();

  await page.goto(`/login?next=/dashboard/listings/${listing.id}`);
  await pages.check();
  await signInThroughForm(page, host);

  const photos = page.getByRole("list", { name: "Photos of the listing" });

  const photo = (place: number) =>
    photos.getByRole("img", {
      name: `Photo ${String(place)} of 2 of ${listing.title}`,
    });

  await page
    .getByLabel(/^Add photos/)
    .setInputFiles([
      await photoOf(page, "blue.jpg", "#2563eb"),
      await photoOf(page, "green.jpg", "#16a34a"),
    ]);

  // Sent to the bucket, prepared by the worker, and shown without a reload.
  await expect(photo(1)).toBeVisible({ timeout: 15_000 });
  await expect(photo(2)).toBeVisible({ timeout: 15_000 });
  await expect(photos.getByRole("listitem").first()).toContainText("Cover");
  await pages.check();

  const kept = await photo(2).getAttribute("src");

  await page.getByRole("button", { name: "Move photo 2 earlier" }).click();
  await expect(photo(1)).toHaveAttribute("src", kept ?? "");

  const stranger = await another();

  await stranger.goto(`/listings/${listing.id}`);
  await pages.check(stranger);
  await stranger.getByRole("button", { name: /^Photo 1 of 2/ }).click();

  const viewer = stranger.getByRole("dialog", { name: listing.title });

  await expect(
    viewer.getByRole("img", { name: /^Photo 1 of 2/ }),
  ).toBeVisible();
  await viewer.getByRole("button", { name: "Next" }).click();
  await expect(
    viewer.getByRole("img", { name: /^Photo 2 of 2/ }),
  ).toBeVisible();
  await pages.check(stranger);
  // Round the end, back to the first.
  await stranger.keyboard.press("ArrowRight");
  await expect(
    viewer.getByRole("img", { name: /^Photo 1 of 2/ }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Remove photo 2" }).click();

  const dialog = page.getByRole("alertdialog", { name: "Remove photo 2?" });

  await expect(dialog).toBeVisible();
  await pages.check();
  await dialog.getByRole("button", { name: "Remove photo" }).click();
  await expect(dialog).toBeHidden();
  await expect(photos.getByRole("listitem")).toHaveCount(1);

  await stranger.goto(`/listings/${listing.id}`);

  const shown = stranger.getByRole("img", {
    name: `Photo 1 of 1 of ${listing.title}`,
  });

  await expect(shown).toHaveAttribute("src", kept ?? "");
  // Drawn, not merely named: the file came through the site from the bucket.
  await expect
    .poll(() => shown.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);
  await pages.check(stranger);

  await stranger.getByRole("button", { name: /^Photo 1 of 1/ }).click();
  await expect(viewer).toBeVisible();
  await pages.check(stranger);
});

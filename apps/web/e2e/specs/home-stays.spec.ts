import { expect, test } from "../support/fixtures";
import { signInThroughForm } from "../support/session";

test("a stay its host has just saved is among the newest on the home page, and a stranger opens it from there", async ({
  page,
  pages,
  arrange,
  another,
}) => {
  const listing = await arrange.listing();
  const title = `Newest: ${listing.title}`.slice(0, 100);

  // The home page's list is a cached read other tests have filled, with stays since retired
  // among them, and a listing arranged over HTTP marks nothing stale. A save through the
  // form does.
  const hostPage = await another();

  await hostPage.goto(`/login?next=/dashboard/listings/${listing.id}`);
  await pages.check(hostPage);
  await signInThroughForm(hostPage, await arrange.host());
  await expect(hostPage.getByLabel("Title", { exact: true })).toHaveValue(
    listing.title,
  );
  await pages.check(hostPage);
  await hostPage.getByLabel("Title", { exact: true }).fill(title);
  await hostPage.getByRole("button", { name: "Save changes" }).click();
  await expect(hostPage).toHaveURL("/dashboard");
  await expect(hostPage.getByText(title, { exact: true })).toBeVisible();
  await pages.check(hostPage);

  await page.goto("/");

  const stays = page.getByRole("region", { name: "New on StayDesk" });
  const stay = stays.getByRole("link", { name: title });

  // Stale rather than emptied: the page served first may still be the one before the save.
  await expect(async () => {
    await page.reload();
    await expect(stay).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 10_000 });
  await expect(stays.getByRole("listitem")).toHaveCount(3);
  await pages.check();

  await stay.click();

  await expect(page).toHaveURL(`/listings/${listing.id}`);
  await expect(
    page.getByRole("heading", { level: 1, name: title }),
  ).toBeVisible();
  await pages.check();
});

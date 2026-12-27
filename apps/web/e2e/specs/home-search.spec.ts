import { randomUUID } from "node:crypto";
import { expect, test } from "../support/fixtures";
import { dayIn } from "../support/stay";

test("a stranger searches from the home page and lands on the stays that match", async ({
  page,
  pages,
  arrange,
}) => {
  // The attempt's own city keeps the search clear of the seed and of other scenarios.
  const city = `Search Bay ${randomUUID()}`;
  const large = await arrange.listing({
    title: "A house for the whole family",
    city,
    capacity: 6,
  });
  const small = await arrange.listing({
    title: "A room for two",
    city,
    capacity: 2,
  });
  const from = dayIn(large.timeZone, 10);
  const to = dayIn(large.timeZone, 12);

  await page.goto("/");
  await expect(
    page.getByRole("region", { name: "New on StayDesk" }).getByRole("listitem"),
  ).toHaveCount(6);
  await pages.check();

  const search = page.getByRole("search", { name: "Find a stay" });
  await search.getByLabel("City").fill(city);
  await search.getByLabel("Check in").fill(from);
  await search.getByLabel("Check out").fill(to);
  await search.getByLabel("Guests").fill("4");
  await search.getByRole("button", { name: "Search stays" }).click();

  await expect(page).toHaveURL(
    `/listings?${new URLSearchParams({ city, from, to, guests: "4" }).toString()}`,
  );
  await expect(page.getByRole("link", { name: large.title })).toBeVisible();
  await expect(page.getByRole("link", { name: small.title })).toHaveCount(0);
  await pages.check();
});

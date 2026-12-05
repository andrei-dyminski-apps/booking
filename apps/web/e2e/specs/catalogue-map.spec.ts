import { randomUUID } from "node:crypto";
import { expect, test } from "../support/fixtures";

/**
 * A catalogue address carrying a map area, as somebody sends it, on a stack with no maps
 * key: no map is drawn, and the area is still a filter — the list holds what lies inside
 * it, and its chip takes it off.
 */
test("a map area in a catalogue link narrows the list without a map, and its chip takes it off", async ({
  page,
  pages,
  arrange,
}) => {
  // The attempt's own city isolates both searches from seed data and cached answers.
  const city = `Map Cove ${randomUUID()}`;
  const inside = await arrange.listing({
    title: "Inside the map area",
    city,
    address: { addressLine1: "2 Shore Road", latitude: 0, longitude: 0 },
  });
  const outside = await arrange.listing({
    title: "Outside the map area",
    city,
    address: { addressLine1: "3 Shore Road", latitude: 5, longitude: 0 },
  });
  const search = `/listings?${new URLSearchParams({ city }).toString()}`;

  await page.goto(`${search}&bounds=-1,-1,1,1`);

  await expect(
    page.getByRole("heading", { level: 1, name: "Stays" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: inside.title })).toBeVisible();
  await expect(page.getByRole("link", { name: outside.title })).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(1);
  await expect(
    page.getByRole("region", { name: "Map of the stays" }),
  ).toHaveCount(0);
  await pages.check();

  await page.getByRole("link", { name: "Map area: Custom" }).click();

  await expect(page).toHaveURL(search);
  await expect(
    page.getByRole("link", { name: "Map area: Custom" }),
  ).toHaveCount(0);
  await expect(page.getByRole("link", { name: outside.title })).toBeVisible();
  await expect(page.getByRole("link", { name: inside.title })).toBeVisible();
  await pages.check();
});

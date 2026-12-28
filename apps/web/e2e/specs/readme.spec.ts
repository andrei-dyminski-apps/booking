import { expect, test } from "../support/fixtures";
import { openFromMenu } from "../support/shell";

test("a tile of the home page opens the README section it is about", async ({
  page,
  pages,
}) => {
  await page.goto("/");
  await pages.check();

  await page.getByRole("link", { name: "Leases instead of locks" }).click();

  await expect(page).toHaveURL("/readme#leases");
  await expect(
    page.getByRole("heading", { level: 2, name: "Leases" }),
  ).toBeInViewport();
  await pages.check();

  // The contents move within the page; what leads off the site opens beside it.
  await page
    .getByRole("navigation", { name: "On this page" })
    .getByRole("link", { name: "Architecture" })
    .click();

  await expect(page).toHaveURL("/readme#architecture");
  await expect(page.getByRole("group", { name: "Diagram" })).toBeInViewport();
  await expect(
    page.getByRole("link", { name: "Full README on GitHub" }),
  ).toHaveAttribute("target", "_blank");
});

test("a stranger opens how it is built from the menu and follows a tile to its section", async ({
  page,
  pages,
}) => {
  await page.goto("/");
  await pages.check();
  await openFromMenu(page, "Under the hood");

  await expect(page).toHaveURL("/readme");

  const tiles = page.getByRole("region", { name: "Highlights" });

  await expect(tiles.getByRole("link")).toHaveCount(15);
  await pages.check();

  await tiles.getByRole("link", { name: "Errors seen, data kept" }).click();

  await expect(page).toHaveURL("/readme#sentry");
  await expect(
    page.getByRole("heading", { level: 3, name: "Sentry" }),
  ).toBeInViewport();
});

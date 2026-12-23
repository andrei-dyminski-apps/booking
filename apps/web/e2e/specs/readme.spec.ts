import { expect, test } from "../support/fixtures";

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

import { randomInt } from "node:crypto";
import { expectInCatalogue, livePrice } from "../support/catalogue";
import { expect, test } from "../support/fixtures";
import { EVERY_TARGET, TARGET } from "../target";
import { signInThroughForm } from "../support/session";
import { sidebarLink } from "../support/shell";

test(
  "a host creates a listing, edits it and deletes it, and the catalogue follows each change",
  { tag: EVERY_TARGET },
  async ({ page, pages, arrange }) => {
    const host = await arrange.host();
    // A price no other listing has, so the catalogue's search for it is the host's listing
    // alone, at an address nothing else has read — on the deployment, where visitors list
    // stays of their own and earlier runs' pages are still cached, the run's own (`livePrice`).
    const dollars =
      TARGET === "live" ? livePrice("hostListing") : randomInt(1_000, 2_000);
    const search = `/listings?city=Porto&country=PT&minPrice=${String(dollars)}&maxPrice=${String(dollars)}`;
    const title = `Boathouse at $${String(dollars)}`;
    const renamed = `Boathouse with a new roof at $${String(dollars)}`;

    await page.goto("/login?next=/dashboard");
    await pages.check();
    await signInThroughForm(page, host);

    // The host is the test's own on the local stacks and starts with nothing. On the
    // deployment it is the suite's own, whose listings an earlier test's clean-up may have
    // failed to retire: there the scenario answers for its own listing alone.
    const fresh = TARGET !== "live";

    // With a maps key — the deployment's — the form looks the address up and pins it, and
    // the coordinates are typed only once the host asks to; without one they are typed.
    const typeCoordinates = async () => {
      const typed = page.getByRole("button", {
        name: "Type the coordinates instead",
      });
      await expect(page.getByLabel("Latitude").or(typed)).toBeVisible();
      if (await typed.isVisible()) await typed.click();
    };

    const editLink = (named: string) =>
      page
        .getByRole("main")
        .getByRole("listitem")
        .filter({ has: page.getByText(named, { exact: true }) })
        .getByRole("link", { name: "Edit", exact: true });

    await expect(
      page.getByRole("heading", { level: 1, name: "Dashboard" }),
    ).toBeVisible();
    if (fresh) await expect(page.getByText("No listings yet")).toBeVisible();
    await pages.check();

    // Created.
    await page.getByRole("link", { name: "New listing" }).first().click();
    await expect(page).toHaveURL("/dashboard/listings/new");
    await pages.check();

    await page.getByLabel("Title", { exact: true }).fill(title);
    await page
      .getByLabel("Description", { exact: true })
      .fill("A room over the water, with a ladder down to it.");
    await page.getByLabel("City", { exact: true }).fill("Porto");
    await page.getByLabel("Country", { exact: true }).click();
    await page
      .getByRole("combobox", { name: "Search countries" })
      .fill("portu");
    await page.getByRole("option", { name: "Portugal", exact: true }).click();
    // A listing requires its country, so the form offers no way back to none.
    await expect(
      page.getByRole("button", { name: "Clear country" }),
    ).toHaveCount(0);
    await page
      .getByLabel("Default price per night", { exact: true })
      .fill(String(dollars));
    await page.getByLabel("Capacity", { exact: true }).fill("2");
    const street = "2 Harbour Lane";
    // The street is required: a listing without one is refused under its box.
    await page.getByRole("button", { name: "Create listing" }).click();
    await expect(page.getByLabel("Street address")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await page.getByLabel("Street address").fill(street);
    await page.getByLabel("Apartment, unit or building").fill("Unit B");
    await page.getByLabel("Postal code").fill("4000");
    await page.getByLabel("District").fill("Ribeira");
    await typeCoordinates();
    await page.getByLabel("Latitude").fill("0.0000001");
    await page.getByRole("button", { name: "Create listing" }).click();
    await expect(page.getByLabel("Longitude")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await expect(page.getByLabel("Latitude")).toHaveAttribute(
      "aria-invalid",
      "false",
    );
    await page.getByLabel("Longitude").fill("-8.61");
    await expect(page.getByLabel("Longitude")).toHaveAttribute(
      "aria-invalid",
      "false",
    );
    await page.getByRole("button", { name: "Create listing" }).click();

    // Where there is a bucket for photos, publishing leads to where they are added; the
    // deployment may have none.
    await expect(page).toHaveURL(
      TARGET === "live"
        ? /\/dashboard(\/listings\/[0-9a-f-]{36}\?published=1)?$/
        : /\/dashboard\/listings\/[0-9a-f-]{36}\?published=1$/,
    );
    if (TARGET !== "live") {
      await expect(page.getByText(/^Your listing is on offer\./)).toBeVisible();
      await pages.check();
    }
    await sidebarLink(page, "Dashboard").click();
    await expect(page).toHaveURL("/dashboard");
    await expect(page.getByText(title, { exact: true })).toBeVisible();
    await pages.check();

    await page.goto("/listings");
    await page.getByRole("button", { name: "Filters" }).click();
    const filters = page.getByRole("dialog", { name: "Filter the catalogue" });

    await filters.getByLabel("City", { exact: true }).fill("Porto");
    await filters.getByLabel("Country", { exact: true }).click();
    await page
      .getByRole("combobox", { name: "Search countries" })
      .fill("portu");
    await page
      .getByRole("combobox", { name: "Search countries" })
      .press("Enter");
    await filters
      .getByRole("spinbutton", { name: "Price from" })
      .fill(String(dollars));
    await filters
      .getByRole("spinbutton", { name: "Price to" })
      .fill(String(dollars));
    await filters.getByRole("button", { name: "Show stays" }).click();

    await expect(page).toHaveURL(search);
    await expect(
      page.getByRole("link", { name: title, exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Porto, Portugal", { exact: true }),
    ).toBeVisible();
    await pages.check();

    // Edited.
    await sidebarLink(page, "Dashboard").click();
    await editLink(title).click();
    await expect(page).toHaveURL(/\/dashboard\/listings\/[0-9a-f-]{36}$/);
    await expect(page.getByLabel("Title", { exact: true })).toHaveValue(title);
    await expect(page.getByLabel("City", { exact: true })).toHaveValue("Porto");
    await expect(page.getByLabel("Country", { exact: true })).toHaveText(
      "Portugal",
    );
    await pages.check();

    await expect(page.getByLabel("Street address")).toHaveValue(street);
    await expect(page.getByLabel("District")).toHaveValue("Ribeira");
    await typeCoordinates();
    await expect(page.getByLabel("Latitude")).toHaveValue("0.0000001");
    await expect(page.getByLabel("Longitude")).toHaveValue("-8.61");
    await page.getByLabel("City", { exact: true }).fill("porto");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(
      page.getByText(
        "Confirm or update the check-in address to change the city or country",
      ),
    ).toBeVisible();
    await page
      .getByRole("switch", {
        name: "Keep the existing check-in address for the new city or country",
      })
      .click();

    await page.getByLabel("Title", { exact: true }).fill(renamed);
    await page.getByRole("button", { name: "Save changes" }).click();

    await expect(page).toHaveURL("/dashboard");
    await expect(page.getByText(renamed, { exact: true })).toBeVisible();
    await pages.check();

    await expectInCatalogue(page, pages, search, renamed);

    // Deleted.
    await sidebarLink(page, "Dashboard").click();
    await editLink(renamed).click();
    await expect(page.getByLabel("Title", { exact: true })).toHaveValue(
      renamed,
    );
    await pages.check();

    await page.getByRole("button", { name: "Delete listing" }).click();

    const dialog = page.getByRole("alertdialog", {
      name: "Delete this listing?",
    });

    await expect(dialog).toBeVisible();
    await pages.check();
    await dialog.getByRole("button", { name: "Delete permanently" }).click();

    await expect(page).toHaveURL("/dashboard");
    await expect(page.getByText(renamed, { exact: true })).toBeHidden();
    if (fresh) await expect(page.getByText("No listings yet")).toBeVisible();
    await pages.check();

    await expectInCatalogue(page, pages, search, null);
  },
);

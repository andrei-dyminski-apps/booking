import { describe, expect, it } from "vitest";
import { REPOSITORY_URL } from "#shared/config";
import { readmeLink } from "./readme-link";

const ANCHORS = new Set(["payments"]);
const BLOB = `${REPOSITORY_URL}/blob/main`;

describe("readmeLink", () => {
  it.each([
    ["README.md", "docs/booking-and-payments.md#payments", "#payments", false],
    ["docs/booking-and-payments.md", "#payments", "#payments", false],
    ["docs/api.md", "booking-and-payments.md#payments", "#payments", false],
    ["README.md", "#quick-start", `${REPOSITORY_URL}#quick-start`, true],
    ["docs/api.md", "../README.md#try-it", `${REPOSITORY_URL}#try-it`, true],
    ["docs/api.md", "plan.md", `${BLOB}/docs/plan.md`, true],
    ["docs/api.md", "api.md#endpoints", `${BLOB}/docs/api.md#endpoints`, true],
    ["README.md", "./docs/plan.md", `${BLOB}/docs/plan.md`, true],
    [
      "docs/development.md",
      "../.github/workflows/ci.yml",
      `${BLOB}/.github/workflows/ci.yml`,
      true,
    ],
    ["README.md", "https://docs.nestjs.com", "https://docs.nestjs.com", true],
  ])("in %s resolves %s", (file, href, expected, external) => {
    expect(readmeLink(href, file, ANCHORS)).toEqual({
      href: expected,
      external,
    });
  });
});

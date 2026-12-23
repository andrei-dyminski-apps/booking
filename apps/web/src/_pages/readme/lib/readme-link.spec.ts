import { describe, expect, it } from "vitest";
import { REPOSITORY_URL } from "#shared/config";
import { readmeLink } from "./readme-link";

const ANCHORS = new Set(["payments"]);

describe("readmeLink", () => {
  it.each([
    ["#payments", "#payments", false],
    ["#quick-start", `${REPOSITORY_URL}#quick-start`, true],
    ["https://docs.nestjs.com", "https://docs.nestjs.com", true],
    ["docs/plan.md", `${REPOSITORY_URL}/blob/main/docs/plan.md`, true],
    ["./docs/plan.md", `${REPOSITORY_URL}/blob/main/docs/plan.md`, true],
    [
      ".github/workflows/ci.yml",
      `${REPOSITORY_URL}/blob/main/.github/workflows/ci.yml`,
      true,
    ],
  ])("resolves %s", (href, expected, external) => {
    expect(readmeLink(href, ANCHORS)).toEqual({ href: expected, external });
  });
});

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { README_SECTIONS, README_SUBSECTIONS } from "#shared/config";
import { diagramSvg } from "./diagram-svg";
import { readmeSections } from "./readme-sections";

const README = readFileSync(
  new URL("../../../../../../README.md", import.meta.url),
  "utf8",
);

describe("readmeSections", () => {
  it("takes a section with what is nested in it and stops at the next of its level", () => {
    const source =
      "# Top\n## One\na\n### Inner\nb\n## Two\nc\n### Three\nd\n### Four\ne\n";

    expect(readmeSections(source, ["one", "three"])).toEqual([
      { id: "one", title: "One", level: 2, body: "a\n" },
      { id: "inner", title: "Inner", level: 3, body: "b\n" },
      { id: "three", title: "Three", level: 2, body: "d\n" },
    ]);
  });

  it("leaves a comment in a fenced block in the body", () => {
    const source = "## One\n```sh\n## not a heading\n```\n## Two\n";

    expect(readmeSections(source, ["one"])).toEqual([
      {
        id: "one",
        title: "One",
        level: 2,
        body: "```sh\n## not a heading\n```\n",
      },
    ]);
  });

  it("numbers a repeated heading by the whole document, as GitHub does", () => {
    const source = "## Setup\n## Web\n### Setup\nweb\n";

    expect(readmeSections(source, ["web"]).map(({ id }) => id)).toEqual([
      "web",
      "setup-1",
    ]);
  });
});

// The README is edited without the site in mind: a heading renamed there would drop a
// section from the page, or leave a tile of the home page pointing at nothing.
describe("the root README", () => {
  const sections = readmeSections(README, README_SECTIONS);

  it("has every heading the site links to", () => {
    expect(sections.map(({ id }) => id)).toEqual(
      expect.arrayContaining([...README_SECTIONS, ...README_SUBSECTIONS]),
    );
  });

  it("goes no deeper than the two heading levels the page draws", () => {
    expect(Math.max(...sections.map(({ level }) => level))).toBe(3);
  });

  it("has only diagrams the page can draw, without a font from elsewhere", () => {
    const diagrams = sections.flatMap(({ body }) =>
      [...body.matchAll(/```mermaid\n([\s\S]*?)```/g)].map(([, code = ""]) =>
        diagramSvg(code),
      ),
    );

    expect(diagrams).toHaveLength(1);
    for (const svg of diagrams) {
      expect(svg).toContain("<svg");
      expect(svg).not.toContain("@import");
      // A shape the library does not know keeps its brackets and quotes in the label.
      expect(svg).not.toMatch(/data-label="[^"]*&quot;/);
    }
  });
});

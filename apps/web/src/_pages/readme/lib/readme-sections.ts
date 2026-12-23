import GithubSlugger from "github-slugger";

/** One heading of the README and the Markdown under it, up to the next heading. */
export type ReadmeSection = {
  /** The anchor GitHub gives the heading, so one fragment works on both. */
  id: string;
  title: string;
  /** The heading's level on the page: 2 for a section asked for, deeper for what it holds. */
  level: number;
  body: string;
};

const HEADING = /^(#{1,6})\s+(.+?)\s*$/;
const FENCE = /^\s*(`{3,}|~{3,})/;

/**
 * Cuts the asked-for sections out of the README, each with everything nested in it, in the
 * document's order.
 *
 * Every heading of the document goes through the slugger, the left out ones included:
 * GitHub numbers a repeated heading by its place in the whole file. A `#` inside a fenced
 * block is a shell comment, not a heading.
 */
export function readmeSections(
  source: string,
  wanted: readonly string[],
): ReadmeSection[] {
  const slugger = new GithubSlugger();
  const sections: ReadmeSection[] = [];
  let rootDepth: number | null = null;
  let fence: string | null = null;

  for (const line of source.split(/\r?\n/)) {
    const marker = FENCE.exec(line)?.[1];

    if (fence !== null) {
      if (marker?.startsWith(fence)) fence = null;
    } else if (marker !== undefined) {
      fence = marker;
    } else {
      const [, hashes, text] = HEADING.exec(line) ?? [];

      if (hashes !== undefined && text !== undefined) {
        const depth = hashes.length;
        const id = slugger.slug(text);

        if (wanted.includes(id)) rootDepth = depth;
        else if (rootDepth !== null && depth <= rootDepth) rootDepth = null;

        if (rootDepth !== null) {
          sections.push({
            id,
            title: text.replaceAll("`", ""),
            level: 2 + depth - rootDepth,
            body: "",
          });
        }

        continue;
      }
    }

    const current = sections.at(-1);

    if (rootDepth !== null && current !== undefined)
      current.body += `${line}\n`;
  }

  return sections;
}

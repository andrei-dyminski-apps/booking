import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ReadmeFile } from "#shared/config";
import { ExternalLink } from "#shared/ui";
import { diagramSvg } from "../lib/diagram-svg";
import { readmeLink } from "../lib/readme-link";

const LINK_CLASS =
  "font-medium text-foreground underline underline-offset-4 hover:no-underline";

/** What scrolls sideways has to be reachable by keyboard, so it takes focus. */
const SCROLLER_CLASS =
  "overflow-x-auto rounded-lg border outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

/** The Markdown of one section: its links resolved for the site, its diagrams drawn. */
export const ReadmeMarkdown = ({
  children,
  file,
  anchors,
}: {
  children: string;
  /** The file the section is from, which its relative links are resolved against. */
  file: ReadmeFile;
  /** The headings the page holds, which decide whether an anchor stays on it. */
  anchors: ReadonlySet<string>;
}) => (
  <Markdown
    remarkPlugins={[remarkGfm]}
    components={{ ...COMPONENTS, a: linkWithin(file, anchors) }}
  >
    {children}
  </Markdown>
);

const linkWithin = (
  file: ReadmeFile,
  anchors: ReadonlySet<string>,
): Components["a"] =>
  function ReadmeAnchorLink({ href = "", children }) {
    const link = readmeLink(href, file, anchors);

    return link.external ? (
      <ExternalLink href={link.href} className={LINK_CLASS}>
        {children}
      </ExternalLink>
    ) : (
      <a href={link.href} className={LINK_CLASS}>
        {children}
      </a>
    );
  };

const COMPONENTS: Components = {
  p: ({ children }) => <p className="leading-7">{children}</p>,
  ul: ({ children }) => (
    <ul className="flex list-disc flex-col gap-2 pl-5 leading-7">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="flex list-decimal flex-col gap-2 pl-5 leading-7">
      {children}
    </ol>
  ),
  strong: ({ children }) => (
    <strong className="font-semibold text-foreground">{children}</strong>
  ),
  code: ({ children }) => (
    <code className="rounded-sm bg-muted px-1 py-0.5 font-mono text-[0.85em] wrap-break-word text-foreground">
      {children}
    </code>
  ),
  pre: ({ node, children }) => {
    const code = node?.children[0];

    if (code?.type === "element") {
      const text = code.children[0];
      const language = code.properties.className;

      if (
        text?.type === "text" &&
        Array.isArray(language) &&
        language.includes("language-mermaid")
      ) {
        return (
          <div
            role="group"
            aria-label="Diagram"
            tabIndex={0}
            className={`${SCROLLER_CLASS} p-4 [&>svg]:h-auto [&>svg]:w-full [&>svg]:min-w-3xl`}
            dangerouslySetInnerHTML={{ __html: diagramSvg(text.value) }}
          />
        );
      }
    }

    return (
      <pre
        tabIndex={0}
        className={`${SCROLLER_CLASS} bg-muted p-4 text-sm [&>code]:bg-transparent [&>code]:p-0`}
      >
        {children}
      </pre>
    );
  },
  table: ({ children }) => (
    <div
      role="group"
      aria-label="Table"
      tabIndex={0}
      className={SCROLLER_CLASS}
    >
      <table className="w-full text-left text-sm">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border-b bg-muted px-3 py-2 font-medium text-foreground">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="min-w-20 border-b px-3 py-2 align-top">{children}</td>
  ),
};

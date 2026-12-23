import { renderMermaidSVG } from "beautiful-mermaid";

/**
 * A Mermaid diagram as SVG, drawn on the server so that no diagram library reaches the
 * browser. The colours are the theme's variables, so the theme switch repaints it.
 *
 * Every colour is named: the library falls back to `--muted`, `--accent` and `--border`
 * of its own, and unset they would be read off the site's tokens of the same names, which
 * mean something else. For the same reason none may refer to those three. The
 * `@import` of a Google font it always writes is cut: the site uses the system's fonts.
 */
export function diagramSvg(source: string): string {
  return renderMermaidSVG(source, {
    bg: "var(--background)",
    fg: "var(--foreground)",
    line: "var(--muted-foreground)",
    accent: "var(--foreground)",
    muted: "var(--muted-foreground)",
    surface: "var(--secondary)",
    border: "var(--ring)",
    font: "system-ui",
    transparent: true,
    padding: 8,
  }).replace(/@import url\([^)]*\);/g, "");
}

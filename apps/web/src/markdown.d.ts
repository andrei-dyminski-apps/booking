/** A Markdown file is imported as its text: the `*.md` rule of `next.config.js`. */
declare module "*.md" {
  const content: string;
  export default content;
}

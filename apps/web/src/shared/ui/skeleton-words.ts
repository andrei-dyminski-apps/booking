/**
 * The words a skeleton is drawn over, unreadable: each run of letters turned back to front.
 * The same letters take the same width and the text wraps in the same places, but the words
 * themselves are not sent. A `loading.tsx` answers before the page has checked who is
 * asking, so an admin's screen would otherwise reach a guest who is refused it.
 */
export function skeletonWords(text: string): string {
  return text.replace(/\p{L}+/gu, (word) => [...word].reverse().join(""));
}

/** What a photo is called: a host is not asked to describe one, so it is named by its place. */
export function photoAlt(index: number, count: number, title: string): string {
  return `Photo ${String(index + 1)} of ${String(count)} of ${title}`;
}

/**
 * Order two server ids. Mastodon ids are numeric strings of varying length,
 * so a plain string compare puts "99" after "100"; compare length first.
 */
export function compareIds(a: string, b: string): number {
  if (a.length !== b.length) return a.length - b.length;
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Small string helpers written as loops instead of end-anchored regexes, so they stay linear on
 * any input: Geranos reads files and tool output from repos it does not control.
 */

/** `s` without any run of the characters in `chars` at its end. */
export function trimEndOf(s: string, chars: string): string {
  let end = s.length;
  while (end > 0 && chars.includes(s.charAt(end - 1))) end--;
  return s.slice(0, end);
}

/** `s` up to its first `sep`, or all of `s` when `sep` is absent. */
export const beforeFirst = (s: string, sep: string): string => s.split(sep, 1)[0] ?? s;

/** Sort order by UTF-16 code unit: the order `Array.prototype.sort()` uses with no comparator. */
export function byCodeUnit(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

/** The digits at the end of `s`, or "" when it does not end in a digit. */
export function trailingDigits(s: string): string {
  let start = s.length;
  while (start > 0 && "0123456789".includes(s.charAt(start - 1))) start--;
  return s.slice(start);
}

/** `s` without one trailing slash. */
export const withoutTrailingSlash = (s: string): string => (s.endsWith("/") ? s.slice(0, -1) : s);

// A major is a digit run after a separator, with any minor/patch tail, before a non-version char.
const MAJOR = /(?<=^|[\s^~<>=v|:[,'"])(\d+)(?:\.\d+)*(?=[.\sx*|,\]'"<>=-]|$)/g;

export const extractMajors = (raw: string): number[] =>
  [...raw.matchAll(MAJOR)].map((m) => Number(m[1]));

/** Replaces matching majors (and their minor/patch tail) with the target major. */
export const rewriteMajors = (
  raw: string,
  shouldReplace: (major: number) => boolean,
  target: number,
): string =>
  raw.replace(MAJOR, (all, major: string) => (shouldReplace(Number(major)) ? String(target) : all));

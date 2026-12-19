// biome-ignore lint/suspicious/noControlCharactersInRegex: ESC starts every colour code we strip.
const ANSI = /\u001b\[[0-9;]*m/g;
const NEWLINE = /\r?\n/;
const TRAILING_NEWLINES = /(?:\r?\n)+$/;

// vitest ` FAIL  file > suite > test` (a suite that failed to load adds ` [ file ]`); jest `FAIL file`
const FAIL_LINE = /^\s*FAIL\s+(\S.*?)(?:\s+\[.*\])?\s*$/;
const JEST_TITLE = /^\s*●\s+(.+?)\s*$/;
const NODE_SPEC = /^\s*✖\s+(.+?)(?:\s+\(\d+(?:\.\d+)?m?s\))?\s*$/;
const TAP_NOT_OK = /^\s*not ok \d+ - (.+?)\s*$/;
const TAP_DIRECTIVE = /\s#\s*(?:SKIP|TODO)\b/i;
const AVA_FAIL = /^\s*✘\s+\[fail\]:\s+(.+?)\s*$/;
const MOCHA_TITLE = /^\s*\d+\) (.+?)\s*$/;
const MOCHA_SUMMARY = /^\s*\d+ failing\s*$/;
/** Headers the runners print with a failure marker that are not test names. */
const NOT_A_TEST: ReadonlySet<string> = new Set([
  "Test suite failed to run",
  "Console",
  "failing tests:",
]);

function nameOn(line: string): string | undefined {
  const tap = TAP_NOT_OK.exec(line);
  if (tap) return TAP_DIRECTIVE.test(line) ? undefined : tap[1];
  return (
    FAIL_LINE.exec(line)?.[1] ??
    JEST_TITLE.exec(line)?.[1] ??
    AVA_FAIL.exec(line)?.[1] ??
    NODE_SPEC.exec(line)?.[1]
  );
}

/**
 * Test names the runner printed as failing (vitest, jest, mocha, node --test, ava), first seen first.
 * Best effort: output it does not recognise gives no names rather than a guess.
 */
export function failingTests(output: string): string[] {
  const names = new Set<string>();
  const mocha: string[] = [];
  let mochaDone = false;
  for (const line of output.replace(ANSI, "").split(NEWLINE)) {
    const name = nameOn(line);
    if (name !== undefined && !NOT_A_TEST.has(name)) names.add(name);
    if (mochaDone) continue;
    // mocha repeats each title after `N failing` split over several lines; the inline list is enough
    if (MOCHA_SUMMARY.test(line)) mochaDone = true;
    else {
      const title = MOCHA_TITLE.exec(line)?.[1];
      if (title !== undefined) mocha.push(title);
    }
  }
  // numbered lines only count when mocha's summary proves they were mocha's
  if (mochaDone) for (const t of mocha) names.add(t);
  return [...names];
}

export function tailLines(text: string, n: number): string {
  return text.replace(TRAILING_NEWLINES, "").split(NEWLINE).slice(-n).join("\n");
}

const STALE_LOCKFILE = [
  /ERR_PNPM_OUTDATED_LOCKFILE/,
  /npm ci` can only install packages when your package\.json and package-lock\.json/,
  /lockfile needs to be updated/i,
  // yarn 2+ under --immutable
  /YN0028: .*lockfile would have been modified/,
];

/** The frozen install refused because a moved pin changed package.json but not the lockfile. */
export const staleLockfile = (output: string): boolean =>
  STALE_LOCKFILE.some((re) => re.test(output));

// "ERR" must be followed by ! _ or a space, so a warning that says "prone to errors" is not picked
const ERROR_LINE = /\bERR[!_ ]|\b[Ee]rror\b|Error:|not found/;
const MAX_ERROR_LINES = 6;
const MAX_LINE = 200;

/** The lines that say why a step failed, deduplicated, for the agent's next pass. */
export function errorLines(output: string): string[] {
  const seen = new Set<string>();
  for (const raw of output.split("\n")) {
    const line = raw.trim().slice(0, MAX_LINE);
    if (line && ERROR_LINE.test(line)) seen.add(line);
  }
  return [...seen].slice(-MAX_ERROR_LINES);
}

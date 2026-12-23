import { trimEndOf } from "./text";

// biome-ignore lint/suspicious/noControlCharactersInRegex: ESC starts every colour code we strip.
const ANSI = /\u001b\[[0-9;]*m/g;
const NEWLINE = /\r?\n/;

// vitest ` FAIL  file > suite > test` (a suite that failed to load adds ` [ file ]`); jest `FAIL file`
const FAIL_LINE = /^FAIL\s+(\S.*)$/;
const JEST_TITLE = /^●\s+(\S.*)$/;
const NODE_SPEC = /^✖\s+(\S.*)$/;
const DURATION = /^\(\d+(?:\.\d+)?m?s\)$/;
const TAP_NOT_OK = /^not ok \d+ - (.+)$/;
const TAP_DIRECTIVE = /\s#\s*(?:SKIP|TODO)\b/i;
const AVA_FAIL = /^✘\s+\[fail\]:\s+(\S.*)$/;
// xo prints `path:line:column` once per file, then `✖  line:column  message` for each error in it
const LINT_FILE = /^(\S+\.\w+):\d+:\d+$/;
const LINT_ERROR = /^\d+:\d+\s/;
const MOCHA_TITLE = /^\d+\) (.+)$/;
const MOCHA_SUMMARY = /^\s*\d+ failing\s*$/;
/** Headers the runners print with a failure marker that are not test names. */
const NOT_A_TEST: ReadonlySet<string> = new Set([
  "Test suite failed to run",
  "Console",
  "failing tests:",
]);

/** vitest adds ` [ file ]` after a suite that failed to load. */
function withoutFileTag(name: string): string {
  if (!name.endsWith("]")) return name;
  const at = name.search(/\s\[/);
  return at < 0 ? name : name.slice(0, at).trimEnd();
}

/** node:test ends a failing spec with its time, such as ` (12.5ms)`. */
function withoutDuration(name: string): string {
  const at = name.lastIndexOf("(");
  const timed = at > 0 && /\s/.test(name.charAt(at - 1)) && DURATION.test(name.slice(at));
  return timed ? name.slice(0, at).trimEnd() : name;
}

/** The failing test a trimmed output line names, if any. */
function nameOn(line: string): string | undefined {
  const tap = TAP_NOT_OK.exec(line);
  if (tap) return TAP_DIRECTIVE.test(line) ? undefined : tap[1];
  const fail = FAIL_LINE.exec(line)?.[1];
  if (fail !== undefined) return withoutFileTag(fail);
  const spec = NODE_SPEC.exec(line)?.[1];
  return (
    JEST_TITLE.exec(line)?.[1] ??
    AVA_FAIL.exec(line)?.[1] ??
    (spec === undefined ? undefined : withoutDuration(spec))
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
  let lintFile = "";
  for (const raw of output.replace(ANSI, "").split(NEWLINE)) {
    const line = raw.trim();
    lintFile = LINT_FILE.exec(line)?.[1] ?? lintFile;
    const name = nameOn(line);
    if (name !== undefined && !NOT_A_TEST.has(name))
      names.add(lintFile && LINT_ERROR.test(name) ? `${lintFile}:${name}` : name);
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
  return trimEndOf(text, "\r\n").split(NEWLINE).slice(-n).join("\n");
}

const STALE_LOCKFILE = [
  /ERR_PNPM_(?:FROZEN_LOCKFILE_WITH_)?OUTDATED_LOCKFILE/,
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

import { WORKFLOW_FILE } from "./parsers";
import { SONAR_PROPERTIES } from "./sonarSetup";
import { trimEndOf } from "./text";

/** Agent and IDE config a repo can plant (the AI Hulud worm writes these) at the repo root. */
const ROOT_CONFIG = new Set([
  ".claude",
  ".gemini",
  ".cursor",
  ".cursorrules",
  ".vscode",
  ".mcp.json",
  ".github/copilot-instructions.md",
  // Tirion's own workspace settings, skills and hooks
  ".tirion",
  "tirion-settings.toml",
  ".agents",
]);
const ROOT_CONFIG_PREFIXES = [".windsurf", ".aider"];
// Tirion reads these in subfolders too, so they count at any depth.
const INSTRUCTION_FILES = new Set(["AGENTS.md", "CLAUDE.md", "CLAUDE.local.md", "GEMINI.md"]);

const base = (p: string) => p.slice(p.lastIndexOf("/") + 1);

/** `path` is repo-relative with `/` separators; a path inside a config folder counts as that folder. */
export function isAgentConfig(path: string): boolean {
  if (INSTRUCTION_FILES.has(base(path))) return true;
  if ([...ROOT_CONFIG].some((c) => path === c || path.startsWith(`${c}/`))) return true;
  const top = path.split("/")[0] ?? "";
  return ROOT_CONFIG_PREFIXES.some((p) => top.startsWith(p));
}

const PROTECTED_DIRS = [".github/", ".claude/", ".vscode/", ".husky/"];
const isRcFile = (name: string) => name === ".npmrc" || name.startsWith(".yarnrc");
const escapes = (p: string) => p.startsWith("/") || p.split("/").includes("..");

/**
 * Changed paths an agent pass may not touch: CI, hooks, registry config, agent config, or outside the worktree.
 * `planned` are workflow files whose only change is their dead pins (see `onlyPinLinesChanged`): those may
 * change, since the pin lives there. Planning never clears agent config, rc files or a path outside the worktree.
 * `setup` are the scan files this pass was given the text of. In any other pass they are protected too: the
 * workflow holds the Sonar token, and the properties decide what the gate counts.
 */
export function untrustedPaths(
  changed: readonly string[],
  planned: readonly string[] = [],
  setup: readonly string[] = [],
): string[] {
  return changed.filter(
    (p) =>
      escapes(p) ||
      isRcFile(base(p)) ||
      isAgentConfig(p) ||
      (!setup.includes(p) &&
        !(WORKFLOW_FILE.test(p) && planned.includes(p)) &&
        (p === SONAR_PROPERTIES || PROTECTED_DIRS.some((d) => p.startsWith(d)))),
  );
}

export { WORKFLOW_FILE };

/**
 * True when the only lines that differ are pin lines, each now holding exactly its replacement in place of
 * its old value. Any added, removed or other changed line fails, so a pin edit cannot carry a new CI step.
 */
export function onlyPinLinesChanged(
  before: string,
  after: string,
  pins: readonly { line: number; raw: string; replacement: string | null }[],
): boolean {
  const a = before.split("\n");
  const b = after.split("\n");
  // as written first (a file already wired to setup-node), then without wiring the edit just added
  return pinsOnly(a, b, pins) || pinsOnly(a, withoutSetupNodeWiring(b), pins);
}

function pinsOnly(
  a: readonly string[],
  b: readonly string[],
  pins: readonly { line: number; raw: string; replacement: string | null }[],
): boolean {
  if (a.length !== b.length) return false;
  return a.every((old, i) => {
    if (old === b[i]) return true;
    const pin = pins.find((p) => p.line === i + 1 && p.replacement !== null && old.includes(p.raw));
    return pin !== undefined && b[i] === old.replace(pin.raw, pin.replacement ?? "");
  });
}

const SETUP_NODE = /^(\s*)(?:- )?uses: actions\/setup-node@\S+\s*$/;
// the matrix value, or the repo's own pin file; nothing else may feed setup-node's version
const MATRIX_VERSION =
  /^\s+(?:node-version: \$\{\{ matrix\.[\w-]+ \}\}|node-version-file: (['"]?)\.(?:nvmrc|node-version|tool-versions)\1)\s*$/;
const indentOf = (line: string) => line.length - line.trimStart().length;

/**
 * Drops the lines that hand the matrix Node version to `actions/setup-node` (a `with:` plus
 * `node-version: ${{ matrix.x }}`, or that one line under an existing `with:`). Without them a matrix pin
 * never reaches the runner. Anything else stays, so the line-by-line check still fails closed: if the
 * dropped lines were already in the file, the counts no longer match.
 */
function withoutSetupNodeWiring(lines: readonly string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    out.push(line);
    if (!SETUP_NODE.test(line)) continue;
    const key = indentOf(line) + (line.trimStart().startsWith("- ") ? 2 : 0);
    const next = lines[i + 1] ?? "";
    if (next.trim() !== "with:" || indentOf(next) !== key) continue;
    if (!MATRIX_VERSION.test(lines[i + 2] ?? "") || indentOf(lines[i + 2] ?? "") <= key) continue;
    const added = lines[i + 3] !== undefined && indentOf(lines[i + 3] ?? "") > key;
    // a with block holding only the version was added whole; otherwise only the version line was
    if (!added) i += 2;
    else {
      out.push(next);
      i += 2;
    }
  }
  return out;
}

// Tirion's ask records name tools in its own words, so any absolute path counts, not only writes.
const ABSOLUTE_PATH = /(?:^|[\s("'=])((?:\/|~)[^\s)"',;]*)/g;

/**
 * A relative climb, a variable or command substitution, or a link can land outside the worktree without
 * naming an absolute path, so no lexical check can clear it: the whole ask fails closed.
 */
const OPAQUE_REACH = /(?:^|[\s("'=/])\.\.(?:\/|[\s)"']|$)|[$`]|(?:^|[\s("'])ln\s/;

/** Absolute paths outside `worktree` named in the asks allow-and-record let through. */
export function outsidePaths(asks: readonly string[], worktree: string): string[] {
  const root = trimEndOf(worktree, "/");
  return asks.flatMap((line) =>
    OPAQUE_REACH.test(line)
      ? [line]
      : [...line.matchAll(ABSOLUTE_PATH)]
          .map((m) => m[1] ?? "")
          // a .. segment fails closed: no lexical prefix check can prove where it lands
          .filter(
            (p) =>
              p.startsWith("~") || escapes(p.slice(1)) || (p !== root && !p.startsWith(`${root}/`)),
          ),
  );
}

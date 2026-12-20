import type { Pin, PinKind } from "./pin";
import { extractMajors } from "./version";

const base = (file: string) => file.split("/").at(-1) ?? file;
const VERSION_FILES = new Set([".nvmrc", ".node-version", ".tool-versions", "package.json"]);
/** A CI workflow file; only these may be cleared, and only by `onlyPinLinesChanged`. */
export const WORKFLOW_FILE = /^\.github\/workflows\/[^/]+\.ya?ml$/;

export function isPinFile(file: string): boolean {
  const name = base(file);
  return DOCKERFILE_NAME.test(name) || VERSION_FILES.has(name) || WORKFLOW_FILE.test(file);
}

function pinOf(file: string, kind: PinKind, line: number, raw: string): Pin[] {
  const majors = extractMajors(raw);
  return majors.length ? [{ file, kind, line, raw, major: Math.min(...majors) }] : [];
}

const TOOL_LINE = /^\s*(?:nodejs|node)\s+(\S+)/;
const ENGINES_KEY = /"engines"\s*:/;
const ENGINES_NODE = /"node"\s*:\s*"([^"]+)"/;
const TYPES_NODE = /"@types\/node"\s*:\s*"([^"]+)"/;
const WORKFLOW_KEY = /^\s*(?:-\s+)?(?:node-version|node_version|node)\s*:(.*)$/;
const LIST_ITEM = /^\s*-\s+(\S.*)$/;
const DOCKERFILE_NAME = /^Dockerfile|\.Dockerfile$/;

const NEWLINE = /\r?\n/;
const lines = (src: string) => src.split(NEWLINE);
/** First capture group of a single-group pattern, or undefined when the line does not match. */
const capture = (re: RegExp, line: string) => re.exec(line)?.[1];

const dockerfile = (file: string, src: string) =>
  lines(src).flatMap((l, i) => {
    const image = fromImage(l);
    return image ? pinOf(file, "dockerfile", i + 1, image) : [];
  });

function versionFile(file: string, kind: PinKind, src: string): Pin[] {
  const ls = lines(src).map((l) => l.trim());
  const i = ls.findIndex((l) => l !== "" && !l.startsWith("#"));
  const first = ls[i];
  return first === undefined ? [] : pinOf(file, kind, i + 1, first);
}

const toolVersions = (file: string, src: string) =>
  lines(src).flatMap((l, i) => {
    const version = capture(TOOL_LINE, l);
    return version ? pinOf(file, "tool-versions", i + 1, version) : [];
  });

function packageJson(file: string, src: string): Pin[] {
  const pins: Pin[] = [];
  let inEngines = false;
  lines(src).forEach((l, i) => {
    if (ENGINES_KEY.test(l)) inEngines = true;
    const engine = inEngines ? capture(ENGINES_NODE, l) : undefined;
    if (engine) pins.push(...pinOf(file, "engines", i + 1, engine));
    const types = capture(TYPES_NODE, l);
    if (types) pins.push(...pinOf(file, "types-node", i + 1, types));
    if (inEngines && l.includes("}")) inEngines = false;
  });
  return pins;
}

/** `v` without a ` # comment` tail, trimmed. */
function stripComment(v: string): string {
  const at = v.search(/\s#/);
  return (at < 0 ? v : v.slice(0, at)).trim();
}

/** The `node:` image of a Dockerfile `FROM [--flag ...] image [AS name]` line, or undefined. */
function fromImage(line: string): string | undefined {
  const [from, ...rest] = stripComment(line).split(/\s+/);
  if (from?.toUpperCase() !== "FROM") return undefined;
  const flags = rest.findIndex((t) => !(t.startsWith("--") && t.length > 2));
  const [image, ...stage] = flags < 0 ? [] : rest.slice(flags);
  if (!image?.toLowerCase().startsWith("node:") || image.length === 5) return undefined;
  const named = stage.length === 2 && stage[0]?.toUpperCase() === "AS";
  return stage.length === 0 || named ? image : undefined;
}

function workflow(file: string, src: string): Pin[] {
  const ls = lines(src);
  // Each `- x` line is parsed once; a key reads its block list from these instead of rescanning it.
  const itemPins = ls.map((l, j) => {
    const item = capture(LIST_ITEM, l);
    return item === undefined ? null : pinOf(file, "ci-matrix", j + 1, stripComment(item));
  });
  // listEnd[j]: first line at or after j that is not a `- x` entry
  const listEnd: number[] = [];
  for (let j = ls.length; j >= 0; j--) listEnd[j] = itemPins[j] ? (listEnd[j + 1] ?? j) : j;
  const linesWithPins = itemPins.flatMap((p, j) => (p?.length ? [j] : []));
  let next = 0;
  return ls.flatMap((l, i) => {
    const raw = capture(WORKFLOW_KEY, l);
    if (raw === undefined) return [];
    const value = stripComment(raw.trimStart());
    if (value !== "") return pinOf(file, "ci-matrix", i + 1, value);
    // block list under the key: the pins of the consecutive `- x` entries after it
    while ((linesWithPins[next] ?? Infinity) <= i) next++;
    const items: Pin[] = [];
    for (let k = next; (linesWithPins[k] ?? Infinity) < (listEnd[i + 1] ?? i); k++) {
      items.push(...(itemPins[linesWithPins[k] ?? -1] ?? []));
    }
    return items;
  });
}

export function parsePins(file: string, src: string): Pin[] {
  const name = base(file);
  if (DOCKERFILE_NAME.test(name)) return dockerfile(file, src);
  if (name === ".nvmrc") return versionFile(file, "nvmrc", src);
  if (name === ".node-version") return versionFile(file, "node-version", src);
  if (name === ".tool-versions") return toolVersions(file, src);
  if (name === "package.json") return packageJson(file, src);
  return WORKFLOW_FILE.test(file) ? workflow(file, src) : [];
}

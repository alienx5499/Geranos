import type { Pin, PinKind } from "./pin";
import { extractMajors } from "./version";

const base = (file: string) => file.split("/").at(-1)!;
const VERSION_FILES = new Set([".nvmrc", ".node-version", ".tool-versions", "package.json"]);
const WORKFLOW = /^\.github\/workflows\/[^/]+\.ya?ml$/;

export function isPinFile(file: string): boolean {
  const name = base(file);
  return (
    DOCKERFILE_NAME.test(name) ||
    VERSION_FILES.has(name) ||
    WORKFLOW.test(file)
  );
}

function pinOf(file: string, kind: PinKind, line: number, raw: string): Pin[] {
  const majors = extractMajors(raw);
  return majors.length ? [{ file, kind, line, raw, major: Math.min(...majors) }] : [];
}

const DOCKER_FROM = /^\s*FROM\s+(?:--\S+\s+)*(node:\S+)(?:\s+AS\s+\S+)?\s*(?:#.*)?$/i;
const TOOL_LINE = /^\s*(?:nodejs|node)\s+(\S+)/;
const ENGINES_KEY = /"engines"\s*:/;
const ENGINES_NODE = /"node"\s*:\s*"([^"]+)"/;
const TYPES_NODE = /"@types\/node"\s*:\s*"([^"]+)"/;
const WORKFLOW_KEY = /^\s*(?:-\s+)?(?:node-version|node_version|node)\s*:\s*(.*)$/;
const LIST_ITEM = /^\s*-\s+(\S.*)$/;
const COMMENT_TAIL = /\s+#.*$/;
const DOCKERFILE_NAME = /^Dockerfile|\.Dockerfile$/;

const NEWLINE = /\r?\n/;
const lines = (src: string) => src.split(NEWLINE);

const dockerfile = (file: string, src: string) =>
  lines(src).flatMap((l, i) => {
    const m = DOCKER_FROM.exec(l);
    return m ? pinOf(file, "dockerfile", i + 1, m[1]!) : [];
  });

function versionFile(file: string, kind: PinKind, src: string): Pin[] {
  const ls = lines(src);
  const i = ls.findIndex((l) => l.trim() !== "" && !l.trim().startsWith("#"));
  return i < 0 ? [] : pinOf(file, kind, i + 1, ls[i]!.trim());
}

const toolVersions = (file: string, src: string) =>
  lines(src).flatMap((l, i) => {
    const m = TOOL_LINE.exec(l);
    return m ? pinOf(file, "tool-versions", i + 1, m[1]!) : [];
  });

function packageJson(file: string, src: string): Pin[] {
  const pins: Pin[] = [];
  let inEngines = false;
  lines(src).forEach((l, i) => {
    if (ENGINES_KEY.test(l)) inEngines = true;
    const engine = inEngines && ENGINES_NODE.exec(l);
    if (engine) pins.push(...pinOf(file, "engines", i + 1, engine[1]!));
    const types = TYPES_NODE.exec(l);
    if (types) pins.push(...pinOf(file, "types-node", i + 1, types[1]!));
    if (inEngines && l.includes("}")) inEngines = false;
  });
  return pins;
}

const stripComment = (v: string) => v.replace(COMMENT_TAIL, "").trim();

function workflow(file: string, src: string): Pin[] {
  const ls = lines(src);
  return ls.flatMap((l, i) => {
    const m = WORKFLOW_KEY.exec(l);
    if (!m) return [];
    const value = stripComment(m[1]!);
    if (value !== "") return pinOf(file, "ci-matrix", i + 1, value);
    // block list under the key: take the consecutive `- x` entries
    const items: Pin[] = [];
    for (let j = i + 1; j < ls.length; j++) {
      const item = LIST_ITEM.exec(ls[j]!);
      if (!item) break;
      items.push(...pinOf(file, "ci-matrix", j + 1, stripComment(item[1]!)));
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
  return WORKFLOW.test(file) ? workflow(file, src) : [];
}

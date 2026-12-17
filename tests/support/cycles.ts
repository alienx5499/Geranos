import { readFileSync } from "node:fs";
import { toNodeCycles } from "../../src/adapters/endoflife";

export const TODAY = new Date("2026-12-18");
export const fixture = (path: string) =>
  readFileSync(new URL(`../fixtures/${path}`, import.meta.url), "utf8");
export const cycles = toNodeCycles(JSON.parse(fixture("nodejs-cycles.json")));

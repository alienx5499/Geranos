import type { NodeCycles } from "../application/ports";
import type { NodeCycle } from "../domain/cycles";
import { FETCH_TIMEOUT_MS } from "./http";

const URL_NODEJS = "https://endoflife.date/api/nodejs.json";
const date = (v: unknown) => (typeof v === "string" ? v : null);

export function toNodeCycles(json: unknown): NodeCycle[] {
  if (!Array.isArray(json)) throw new Error("endoflife.date: expected an array");
  return json
    .filter((r) => /^\d+$/.test(String(r.cycle)))
    .map((r) => ({ cycle: Number(r.cycle), eol: date(r.eol), lts: date(r.lts) }));
}

export const endoflifeCycles = (fetchFn: typeof fetch = fetch): NodeCycles => ({
  async fetch() {
    const res = await fetchFn(URL_NODEJS, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`endoflife.date: HTTP ${res.status}`);
    return toNodeCycles(await res.json());
  },
});

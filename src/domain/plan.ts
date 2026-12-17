import type { Pin, PlannedChange } from "./pin";
import { rewriteMajors } from "./version";

const INLINE_ARRAY = /^\[(.*)\]$/;
const uniq = (parts: string[], sep: string) => [...new Set(parts.map((p) => p.trim()))].join(sep);

// Rewriting several majors to one target leaves repeats; remove them so `^22 || ^22` never ships.
function dedupe(kind: Pin["kind"], raw: string): string {
  if (kind === "engines") return uniq(raw.split("||"), " || ");
  const inline = kind === "ci-matrix" ? INLINE_ARRAY.exec(raw)?.[1] : undefined;
  return inline === undefined ? raw : `[${uniq(inline.split(","), ", ")}]`;
}

/** Caller passes a dead pin: its own floor and everything below target are rewritten. */
export function planPinChange(pin: Pin, target: number): PlannedChange | null {
  const rewritten = rewriteMajors(pin.raw, (m) => m < target || m === pin.major, target);
  const to = dedupe(pin.kind, rewritten);
  return to === pin.raw ? null : { from: pin.raw, to };
}

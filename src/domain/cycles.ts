export interface NodeCycle {
  cycle: number;
  /** ISO date, null when no end of life is set */
  eol: string | null;
  /** ISO date LTS began, null when never LTS */
  lts: string | null;
}

/** The ISO date of a moment, UTC. */
export const day = (d: Date) => d.toISOString().slice(0, 10);

export const isDead = (c: NodeCycle, today: Date): boolean => c.eol !== null && c.eol <= day(today);

/** How long a line must have been LTS before Geranos moves repos onto it. */
export const LTS_SETTLE_MONTHS = 6;

/** ISO date `months` later, kept as text: `2026-08-31` + 6 is `2027-02-31`, which still sorts between Feb 28 and Mar 1. */
function addMonths(iso: string, months: number): string {
  const [y, m, rest] = [Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), iso.slice(7)];
  const total = m - 1 + months;
  return `${y + Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}${rest}`;
}

/** Newest LTS that has been LTS for at least 6 months and is not dead (24 in Dec 2026). */
export function targetMajor(cycles: NodeCycle[], today: Date): number {
  const now = day(today);
  const settled = cycles.filter(
    (c) => c.lts !== null && addMonths(c.lts, LTS_SETTLE_MONTHS) <= now && !isDead(c, today),
  );
  if (settled.length === 0) throw new Error("no settled LTS cycle found");
  return Math.max(...settled.map((c) => c.cycle));
}

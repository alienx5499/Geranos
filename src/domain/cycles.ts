export interface NodeCycle {
  cycle: number;
  /** ISO date, null when no end of life is set */
  eol: string | null;
  /** ISO date LTS began, null when never LTS */
  lts: string | null;
}

const day = (d: Date) => d.toISOString().slice(0, 10);

export const isDead = (c: NodeCycle, today: Date): boolean => c.eol !== null && c.eol <= day(today);

/** Smallest jump that is safe: the oldest LTS that is already LTS and not dead (22 in Dec 2026). */
export function targetMajor(cycles: NodeCycle[], today: Date): number {
  const live = cycles.filter((c) => c.lts !== null && c.lts <= day(today) && !isDead(c, today));
  if (live.length === 0) throw new Error("no supported LTS cycle found");
  return Math.min(...live.map((c) => c.cycle));
}

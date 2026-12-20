import type { ShiftClock } from "../application/ports";

/** The machine's clock; tests inject their own so they do not sleep. */
export const realClock: ShiftClock = {
  now: () => Date.now(),
  sleep: (ms) => Bun.sleep(ms),
};

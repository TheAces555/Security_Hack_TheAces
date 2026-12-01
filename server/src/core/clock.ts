import type { ClockState } from "@ccc/shared";

/**
 * Per-city simulated clock. Real time by default; the simulator (Team A) can jump or speed it up.
 * In-memory: resets when the server restarts.
 */
interface CityClock {
  /** Simulated time at the anchor moment. */
  baseSim: number;
  /** Real time at the anchor moment. */
  baseReal: number;
  speed: number;
}

const clocks = new Map<string, CityClock>();

export function now(cityId: string): Date {
  const c = clocks.get(cityId);
  if (!c) return new Date();
  return new Date(c.baseSim + (Date.now() - c.baseReal) * c.speed);
}

export function getClock(cityId: string): ClockState {
  const c = clocks.get(cityId);
  return { now: now(cityId).toISOString(), speed: c?.speed ?? 1, simulated: Boolean(c) };
}

/** Sets the city's time and/or speed. Omitted values keep their current setting. */
export function setClock(cityId: string, opts: { now?: Date; speed?: number }): ClockState {
  const speed = opts.speed ?? clocks.get(cityId)?.speed ?? 1;
  if (!(speed > 0 && speed <= 120)) throw new RangeError("Clock speed must be between 0 and 120");
  clocks.set(cityId, { baseSim: (opts.now ?? now(cityId)).getTime(), baseReal: Date.now(), speed });
  return getClock(cityId);
}

export function resetClock(cityId: string): ClockState {
  clocks.delete(cityId);
  return getClock(cityId);
}

import type { CrisisEvent, Severity } from '../types';

/** A high or critical event nobody has started handling this long after it was received needs attention. */
export const ATTENTION_AFTER_MS = 15 * 60_000;
const URGENT: ReadonlySet<Severity> = new Set(['critical', 'high']);

/**
 * "דורש תשומת לב": high/critical events still waiting for handling ("התקבל") 15 minutes or more after
 * they were received. Starting to handle one (any other status) takes it off the list, whenever it happens.
 * Most severe first, then the one waiting longest.
 */
export function needsAttention(events: readonly CrisisEvent[], now: number): CrisisEvent[] {
  const rank = (e: CrisisEvent) => (e.severity === 'critical' ? 0 : 1);
  return events
    .filter((e) => URGENT.has(e.severity) && e.status === 'received' && now - Date.parse(e.createdAt) >= ATTENTION_AFTER_MS)
    .sort((a, b) => rank(a) - rank(b) || Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

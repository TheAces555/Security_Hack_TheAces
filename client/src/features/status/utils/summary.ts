import type { CrisisEvent } from '../types';

export interface SummaryCounts {
  /** Incidents received since 00:00 today (local time). */
  total: number;
  critical: number;
  inProgress: number;
  received: number;
  resolved: number;
}

/** 00:00 today in the browser's local time. */
export function startOfDay(now: Date): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

const receivedSince = (events: CrisisEvent[], since: number) => events.filter((e) => Date.parse(e.createdAt) >= since);

/** "total" counts today's incidents; the status cards count all of the city's incidents. */
export function computeSummary(events: CrisisEvent[], now: Date = new Date()): SummaryCounts {
  let critical = 0;
  let inProgress = 0;
  let received = 0;
  let resolved = 0;
  for (const e of events) {
    if (e.severity === 'critical' && e.status !== 'resolved') critical++;
    // "בבקרה" (contained) is still being handled, as on the admin screen.
    if (e.status === 'in_progress' || e.status === 'monitoring') inProgress++;
    else if (e.status === 'received') received++;
    else if (e.status === 'resolved') resolved++;
  }
  return { total: receivedSince(events, startOfDay(now)).length, critical, inProgress, received, resolved };
}

export interface ResponseTime {
  /** Sum of (resolved − received) divided by the number of incidents. */
  averageMs: number;
  /** How many incidents the average is based on. */
  count: number;
}

/** Average handling time of incidents received today that are already resolved; null when there are none. */
export function averageResponseTime(events: CrisisEvent[], now: Date = new Date()): ResponseTime | null {
  const durations = receivedSince(events, startOfDay(now))
    .filter((e) => e.status === 'resolved' && e.resolvedAt)
    .map((e) => Math.max(0, Date.parse(e.resolvedAt!) - Date.parse(e.createdAt)));
  if (!durations.length) return null;
  return { averageMs: durations.reduce((s, d) => s + d, 0) / durations.length, count: durations.length };
}

/** "12 דק׳", "2 שע׳ 5 דק׳" */
export function formatDuration(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return 'פחות מדקה';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} דק׳`;
  return m ? `${h} שע׳ ${m} דק׳` : `${h} שע׳`;
}

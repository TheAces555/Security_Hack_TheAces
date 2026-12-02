import { HANDLING_STATUSES, handlingStatus, type HandlingStatus, type Incident, type IncidentRiskResult } from '@ccc/shared';

/**
 * Data for the PDF reports (events and repeating-event trends) over a date range. Pure.
 * Days are the browser's local days; incident and report times come from the database's real clock.
 */

/** A local day as "YYYY-MM-DD" (the value of an <input type="date">). */
export function toYmd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** 00:00 of a "YYYY-MM-DD" local day, or null when it is not a real date. */
function startOfYmd(ymd: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(y, mo - 1, d);
  return date.getFullYear() === y && date.getMonth() === mo - 1 && date.getDate() === d ? date.getTime() : null;
}

export type ReportRange = { from: number; to: number };

/**
 * The range from 00:00 of `fromYmd` to the end of `toYmd`, both days included. A range ending today ends now.
 * Returns a Hebrew error for a missing or impossible date, a start after the end, or an end in the future.
 */
export function rangeFromDates(fromYmd: string, toYmd: string, now: number): ReportRange | { error: string } {
  const from = startOfYmd(fromYmd);
  const toStart = startOfYmd(toYmd);
  if (from === null || toStart === null) return { error: 'יש לבחור תאריך התחלה ותאריך סיום' };
  if (from > toStart) return { error: 'תאריך ההתחלה מאוחר מתאריך הסיום' };
  if (toStart > now) return { error: 'אי אפשר להפיק דוח לתאריך עתידי' };
  const end = new Date(toStart);
  end.setDate(end.getDate() + 1);
  return { from, to: Math.min(end.getTime() - 1, now) };
}

/** Incidents received inside the range (both ends included), oldest first. */
export function incidentsInRange(incidents: readonly Incident[], from: number, to: number): Incident[] {
  return incidents
    .filter((i) => {
      const at = Date.parse(i.created_at);
      return at >= from && at <= to;
    })
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
}

/** Received → closed, for a closed incident; null otherwise. */
export function handlingMs(i: Incident): number | null {
  if (i.status !== 'RESOLVED' || !i.resolved_at) return null;
  return Math.max(0, Date.parse(i.resolved_at) - Date.parse(i.created_at));
}

export interface IncidentSummary {
  total: number;
  critical: number;
  high: number;
  /** התקבל / בטיפול / טופל; an old CONTAINED incident counts as בטיפול. */
  byStatus: Record<HandlingStatus, number>;
  /** Average handling time of the closed incidents; null when none closed. */
  averageHandlingMs: number | null;
  closedCount: number;
}

/** Risk levels come from the city risk assessment (the same as on screen); an incident without one counts in neither. */
export function summarizeIncidents(incidents: readonly Incident[], risks: ReadonlyMap<string, IncidentRiskResult>): IncidentSummary {
  const byStatus = Object.fromEntries(HANDLING_STATUSES.map((s) => [s, 0])) as Record<HandlingStatus, number>;
  let critical = 0;
  let high = 0;
  const handled: number[] = [];
  for (const i of incidents) {
    byStatus[handlingStatus(i.status)] += 1;
    const level = risks.get(i.id)?.band;
    if (level === 'critical') critical += 1;
    if (level === 'high') high += 1;
    const ms = handlingMs(i);
    if (ms !== null) handled.push(ms);
  }
  return {
    total: incidents.length,
    critical,
    high,
    byStatus,
    averageHandlingMs: handled.length ? handled.reduce((s, d) => s + d, 0) / handled.length : null,
    closedCount: handled.length,
  };
}

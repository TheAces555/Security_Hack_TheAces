/**
 * Repeating-event trend ("מגמת אירוע חוזר"), across the day: every report opens a REPEAT_WINDOW_MS
 * (15 minute) window; if that window holds REPEAT_MIN_REPORTS (3) or more reports of the same event type
 * (the opener included), the type is in the trend and all of those reports are listed. A type stays in
 * the trend for the rest of the day; reports of the type that never formed such a burst are not listed.
 * Only the type and the time matter: location, source, severity and every other field are ignored.
 * Pure; used by the status and incident screens.
 */
import { DOMAIN_HE, REPORT_EVENT_TYPE_HE } from "./labels.ts";
import { REPORT_EVENT_TYPES, type Report, type ReportEventType } from "./types.ts";

export const REPEAT_MIN_REPORTS = 3;
export const REPEAT_WINDOW_MS = 15 * 60_000;

export type RepeatingInput = Pick<Report, "id" | "title_he" | "incident_id" | "event_type" | "domain" | "created_at">;

export interface RepeatingTrend {
  /** The event type, or "DOMAIN:<domain>" for a legacy report whose domain has no matching type. */
  typeKey: string;
  typeHe: string;
  /** Every report of this type that is part of a burst today, newest first. */
  reports: RepeatingInput[];
}

const isEventType = (v: string): v is ReportEventType => (REPORT_EVENT_TYPES as readonly string[]).includes(v);

/** Legacy domain-only reports join the type of the same name (CYBER, SECURITY, …), so both contracts group together. */
function typeOf(r: RepeatingInput): { key: string; he: string } {
  if (r.event_type) return { key: r.event_type, he: REPORT_EVENT_TYPE_HE[r.event_type] };
  if (r.domain && isEventType(r.domain)) return { key: r.domain, he: REPORT_EVENT_TYPE_HE[r.domain] };
  if (r.domain) return { key: `DOMAIN:${r.domain}`, he: DOMAIN_HE[r.domain] };
  return { key: "OTHER", he: REPORT_EVENT_TYPE_HE.OTHER };
}

/**
 * Types in the trend among reports received between `since` and `until` (ms epoch, both inclusive; the screens
 * pass the start of today and no end, a PDF report passes its date range). Latest burst first.
 */
export function findRepeatingTrends(reports: readonly RepeatingInput[], since: number, until = Infinity): RepeatingTrend[] {
  const byType = new Map<string, { typeHe: string; items: { r: RepeatingInput; at: number }[] }>();
  for (const r of reports) {
    const at = Date.parse(r.created_at);
    if (!(at >= since && at <= until)) continue;
    const t = typeOf(r);
    const bucket = byType.get(t.key) ?? { typeHe: t.he, items: [] };
    bucket.items.push({ r, at });
    byType.set(t.key, bucket);
  }

  const trends: (RepeatingTrend & { latest: number })[] = [];
  for (const [typeKey, { typeHe, items }] of byType) {
    items.sort((a, b) => a.at - b.at);
    const inBurst = new Array<boolean>(items.length).fill(false);
    // Report i opens [t_i, t_i + 15 min]; `end` is the last report inside it (inclusive).
    for (let i = 0, end = 0; i < items.length; i++) {
      end = Math.max(end, i);
      while (end + 1 < items.length && items[end + 1]!.at - items[i]!.at <= REPEAT_WINDOW_MS) end++;
      if (end - i + 1 >= REPEAT_MIN_REPORTS) inBurst.fill(true, i, end + 1);
    }
    const listed = items.filter((_, i) => inBurst[i]).reverse();
    if (listed.length) trends.push({ typeKey, typeHe, reports: listed.map((x) => x.r), latest: listed[0]!.at });
  }
  return trends.sort((a, b) => b.latest - a.latest).map(({ latest: _, ...t }) => t);
}

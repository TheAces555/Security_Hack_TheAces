/** Figures for the agency screen. Pure: derived from the board items. */
import type { AgencyBoardItem, HandlingState } from "@ccc/shared";

export interface Summary {
  counts: Record<HandlingState, number>;
  /** Still untreated and not yet seen by the city. */
  unseen: number;
  /** Mean of (resolved − reported) over handled items; null when none were handled. */
  averageMs: number | null;
}

export function summarize(items: AgencyBoardItem[]): Summary {
  const counts: Record<HandlingState, number> = { untreated: 0, in_progress: 0, handled: 0 };
  for (const i of items) counts[i.state]++;
  const durations = items.flatMap((i) => (i.resolvedAt ? [Math.max(0, Date.parse(i.resolvedAt) - Date.parse(i.reportedAt))] : []));
  return {
    counts,
    unseen: items.filter((i) => !i.seenByCity).length,
    averageMs: durations.length ? durations.reduce((s, d) => s + d, 0) / durations.length : null,
  };
}

export interface CityRow extends Summary {
  code: string;
  name: string;
  total: number;
}

/** One row per city; the city with the most open events first. */
export function byCity(items: AgencyBoardItem[]): CityRow[] {
  const groups = new Map<string, AgencyBoardItem[]>();
  for (const i of items) groups.set(i.cityCode, [...(groups.get(i.cityCode) ?? []), i]);
  const open = (r: CityRow) => r.counts.untreated + r.counts.in_progress;
  return [...groups]
    .map(([code, own]) => ({ code, name: own[0]!.cityNameHe, total: own.length, ...summarize(own) }))
    .sort((a, b) => open(b) - open(a) || b.total - a.total || a.code.localeCompare(b.code));
}

/** Reports per hour; the last bucket is the hour ending now. */
export function perHour(items: AgencyBoardItem[], now: Date, hours: number): { start: Date; count: number }[] {
  const first = now.getTime() - hours * 3_600_000;
  const buckets = Array.from({ length: hours }, (_, n) => ({ start: new Date(first + n * 3_600_000), count: 0 }));
  for (const i of items) {
    const n = Math.floor((Date.parse(i.reportedAt) - first) / 3_600_000);
    if (n >= 0) buckets[Math.min(n, hours - 1)]!.count++;
  }
  return buckets;
}

/** Open lists: most severe first, then the longest waiting. Handled: most recently closed first. */
export function sortItems(items: AgencyBoardItem[]): AgencyBoardItem[] {
  return [...items].sort((a, b) =>
    a.state === "handled" && b.state === "handled"
      ? (b.resolvedAt ?? "").localeCompare(a.resolvedAt ?? "")
      : (b.reportedSeverity ?? 0) - (a.reportedSeverity ?? 0) || Date.parse(a.reportedAt) - Date.parse(b.reportedAt),
  );
}

import type { CrisisEvent, StatusOverview } from '../types';

export interface SummaryCounts {
  total: number;
  critical: number;
  inProgress: number;
  received: number;
  resolved: number;
}

/** Live counts from the active event list + the shift's historical offsets. */
export function computeSummary(events: CrisisEvent[], overview: StatusOverview | null): SummaryCounts {
  const h = overview?.historicalCounts ?? { critical: 0, inProgress: 0, received: 0, resolved: 0 };
  let critical = 0;
  let inProgress = 0;
  let received = 0;
  let resolved = 0;
  for (const e of events) {
    if (e.severity === 'critical' && e.status !== 'resolved') critical++;
    if (e.status === 'in_progress') inProgress++;
    else if (e.status === 'received') received++;
    else if (e.status === 'resolved') resolved++;
  }
  return {
    total: (overview?.historicalTotal ?? 0) + events.length,
    critical: h.critical + critical,
    inProgress: h.inProgress + inProgress,
    received: h.received + received,
    resolved: h.resolved + resolved,
  };
}

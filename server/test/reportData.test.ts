import { describe, expect, it } from "vitest";
import type { Incident, IncidentRiskResult } from "@ccc/shared";
import { handlingMs, incidentsInRange, rangeFromDates, summarizeIncidents, toYmd } from "../../client/src/features/status/utils/reportData.ts";

// Local-time helpers: the report works in the browser's local day.
const local = (y: number, m: number, d: number, h = 0, min = 0, s = 0, ms = 0) => new Date(y, m - 1, d, h, min, s, ms).getTime();
const NOW = local(2026, 12, 2, 15, 30);

let seq = 0;
const inc = (over: Partial<Incident>): Incident => ({
  id: `i${++seq}`, city_id: "c", title_he: `אירוע ${seq}`, domains: [], correlation_reasons: [], affected_service_keys: [],
  risk_score: 50, risk_breakdown: {} as Incident["risk_breakdown"], trend: "STABLE" as Incident["trend"], predicted_impacts: [],
  status: "OPEN", owner_user_id: null, created_at: new Date(local(2026, 12, 2, 9)).toISOString(),
  updated_at: new Date(local(2026, 12, 2, 9)).toISOString(), resolved_at: null, ...over,
});

describe("rangeFromDates", () => {
  it("today → today runs from 00:00 today until now", () => {
    expect(rangeFromDates("2026-12-02", "2026-12-02", NOW)).toEqual({ from: local(2026, 12, 2), to: NOW });
  });

  it("past days are whole days, the last one included to its final millisecond", () => {
    expect(rangeFromDates("2026-11-30", "2026-12-01", NOW)).toEqual({ from: local(2026, 11, 30), to: local(2026, 12, 1, 23, 59, 59, 999) });
  });

  it("rejects a start after the end, a future end, and missing or malformed dates", () => {
    expect(rangeFromDates("2026-12-02", "2026-12-01", NOW)).toHaveProperty("error");
    expect(rangeFromDates("2026-12-02", "2026-12-03", NOW)).toHaveProperty("error");
    expect(rangeFromDates("", "2026-12-02", NOW)).toHaveProperty("error");
    expect(rangeFromDates("2026-02-30", "2026-12-02", NOW)).toHaveProperty("error");
  });

  it("formats a local day as YYYY-MM-DD", () => expect(toYmd(new Date(2026, 0, 5))).toBe("2026-01-05"));
});

describe("incidentsInRange", () => {
  it("keeps incidents received inside the range (inclusive), oldest first", () => {
    const from = local(2026, 12, 1); const to = local(2026, 12, 1, 23, 59, 59, 999);
    const before = inc({ created_at: new Date(from - 1).toISOString() });
    const first = inc({ created_at: new Date(from).toISOString() });
    const last = inc({ created_at: new Date(to).toISOString() });
    const after = inc({ created_at: new Date(to + 1).toISOString() });
    expect(incidentsInRange([last, after, first, before], from, to).map((i) => i.id)).toEqual([first.id, last.id]);
  });
});

describe("summarizeIncidents", () => {
  it("counts severity levels and statuses, and averages handling time of closed incidents", () => {
    const at = (h: number) => new Date(local(2026, 12, 2, h)).toISOString();
    const list = [
      inc({ status: "OPEN" }),
      inc({ status: "IN_TREATMENT" }),
      inc({ status: "RESOLVED", created_at: at(8), resolved_at: at(9) }),
      inc({ status: "RESOLVED", created_at: at(8), resolved_at: at(11) }),
      inc({ status: "CONTAINED" }),
    ];
    // Levels come from the city risk assessment; the 4th incident has no assessment and counts in neither.
    const bands = ["critical", "high", "low", null] as const;
    const risks = new Map(bands.map((band, n) => [list[n]!.id, { band } as IncidentRiskResult]));
    const s = summarizeIncidents(list, risks);
    // The old CONTAINED state is no longer shown: it counts as בטיפול.
    expect(s).toMatchObject({ total: 5, critical: 1, high: 1, byStatus: { OPEN: 1, IN_TREATMENT: 2, RESOLVED: 2 } });
    expect(s.byStatus).not.toHaveProperty("CONTAINED");
    expect(s.averageHandlingMs).toBe(2 * 3600_000);
    expect(summarizeIncidents([], new Map()).averageHandlingMs).toBeNull();
  });

  it("handling time exists only for closed incidents", () => {
    expect(handlingMs(inc({ status: "OPEN" }))).toBeNull();
    expect(handlingMs(inc({ status: "RESOLVED", created_at: "2026-12-02T08:00:00Z", resolved_at: "2026-12-02T08:45:00Z" }))).toBe(45 * 60_000);
  });
});

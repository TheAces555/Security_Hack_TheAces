import { describe, expect, it } from "vitest";
import { buildSituation, handlingState, isHotspot, type SituationInput } from "../src/admin/situation.ts";

const city = (id: string, code: string) => ({ id, city_code: code, name_he: id, center_lat: 31, center_lng: 34 });
const agency = (id: string, active = true) => ({ id, agency_code: `SECUR0000${id.slice(-1)}`, name_he: id, category: "SECUR" as const, active });

const input: SituationInput = {
  cities: [city("calm", "0000000001"), city("hot", "0000000002"), city("empty", "0000000003")],
  agencies: [agency("a1"), agency("a2", false)],
  incidents: [
    { id: "i1", city_id: "hot", risk_band: "critical", status: "OPEN", created_at: "2026-12-01T11:30:00Z", resolved_at: null },
    { id: "i2", city_id: "hot", risk_band: "high", status: "CONTAINED", created_at: "2026-12-01T10:00:00Z", resolved_at: null },
    { id: "i3", city_id: "hot", risk_band: "critical", status: "RESOLVED", created_at: "2026-12-01T05:00:00Z", resolved_at: "2026-12-01T11:40:00Z" },
    { id: "i4", city_id: "calm", risk_band: null, status: "IN_TREATMENT", created_at: "2026-12-01T11:00:00Z", resolved_at: null },
  ],
  reports: [
    { agency_id: "a1", incident_id: "i1", created_at: "2026-12-01T10:00:00Z" },
    { agency_id: "a1", incident_id: "i1", created_at: "2026-12-01T11:00:00Z" },
    { agency_id: "a2", incident_id: "i1", created_at: "2026-12-01T09:00:00Z" },
    { agency_id: "a1", incident_id: "i3", created_at: "2026-12-01T08:00:00Z" },
    { agency_id: null, incident_id: "i4", created_at: "2026-12-01T12:00:00Z" },
  ],
};

describe("buildSituation", () => {
  const s = buildSituation(input, new Date("2026-12-01T12:00:00Z"));

  it("maps incident status to handling state", () => {
    expect(["OPEN", "IN_TREATMENT", "CONTAINED", "RESOLVED"].map((x) => handlingState(x as "OPEN"))).toEqual(["untreated", "in_progress", "in_progress", "handled"]);
  });

  it("ranks cities by number of incidents, in both directions", () => {
    expect(s.cities.map((c) => c.id)).toEqual(["hot", "calm", "empty"]);
    expect(s.most_incidents).toEqual(["hot", "calm", "empty"]);
    expect(s.fewest_incidents).toEqual(["empty", "calm", "hot"]);
  });

  it("limits each ranking to five cities", () => {
    const many = Array.from({ length: 8 }, (_, n) => city(`c${n}`, `000000001${n}`));
    const ranked = buildSituation({ ...input, cities: many, incidents: [] });
    expect(ranked.most_incidents).toHaveLength(5);
    expect(ranked.fewest_incidents).toHaveLength(5);
  });

  it("averages handling time over resolved incidents only", () => {
    expect(s.cities[0]).toMatchObject({ incident_count: 3, handled_count: 1, avg_handling_ms: 400 * 60_000 });
    expect(s.cities[0]!.handling).toEqual({ untreated: 1, in_progress: 1, handled: 1 });
    expect(s.cities[1]).toMatchObject({ handled_count: 0, avg_handling_ms: null });
  });

  it("describes each agency over the last hour", () => {
    const a1 = s.agencies.find((a) => a.id === "a1")!;
    const a2 = s.agencies.find((a) => a.id === "a2")!;
    // a1: two reports on i1 inside the hour count once. i3 was reported earlier but resolved inside the hour.
    expect(a1).toMatchObject({ reported_count: 1, handled_count: 1, avg_handling_ms: 400 * 60_000 });
    expect(a2).toMatchObject({ reported_count: 0, handled_count: 0, avg_handling_ms: null });
    // An incident resolved more than an hour ago no longer counts.
    const later = buildSituation(input, new Date("2026-12-01T13:00:00Z")).agencies.find((a) => a.id === "a1")!;
    expect(later).toMatchObject({ reported_count: 0, handled_count: 0, avg_handling_ms: null });
    expect(s.totals).toEqual({ cities: 3, active_agencies: 1, open_incidents: 3, critical_open: 1, untreated: 1 });
  });

  it("counts incidents from the last 3 hours and highlights the busiest cities", () => {
    expect(Object.fromEntries(s.cities.map((c) => [c.id, [c.recent_count, c.hotspot]]))).toEqual({
      hot: [2, true],
      calm: [1, false],
      empty: [0, false],
    });
    expect(isHotspot(0, [0, 0])).toBe(false);
    expect(isHotspot(2, [2, 2, 2])).toBe(true);
    expect(isHotspot(3, [9, 3, 0, 0])).toBe(false);
    expect(isHotspot(5, [9, 5, 0, 0])).toBe(true);
  });
});

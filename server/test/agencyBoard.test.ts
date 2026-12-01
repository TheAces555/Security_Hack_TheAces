import { describe, expect, it } from "vitest";
import { buildAgencyBoard, type AgencyBoardRow } from "../src/ingestion/agencyBoard.ts";
import { byCity, perHour, sortItems, summarize } from "../../client/src/features/agency-portal/stats.ts";

const row = (id: string, incident: string | null, status: "OPEN" | "IN_TREATMENT" | "CONTAINED" | "RESOLVED" | null, at: string): AgencyBoardRow => ({
  id,
  incident_id: incident,
  title_he: id,
  reported_severity: 3,
  created_at: at,
  seen_by_city: id === "open",
  cities: { city_code: "0000000001", name_he: "city" },
  incidents: status ? { status, resolved_at: status === "RESOLVED" ? "2026-12-01T11:00:00Z" : null } : null,
});

describe("buildAgencyBoard", () => {
  const items = buildAgencyBoard([
    row("old", "i1", "RESOLVED", "2026-12-01T08:00:00Z"),
    row("new", "i1", "RESOLVED", "2026-12-01T10:00:00Z"),
    row("open", "i2", "OPEN", "2026-12-01T09:00:00Z"),
    row("contained", "i3", "CONTAINED", "2026-12-01T07:00:00Z"),
    row("unlinked", null, null, "2026-12-01T06:00:00Z"),
  ]);

  it("shows one item per incident, newest first", () => {
    expect(items.map((i) => i.titleHe)).toEqual(["new", "open", "contained", "unlinked"]);
  });

  it("maps the incident status to a handling state", () => {
    expect(items.map((i) => i.state)).toEqual(["handled", "untreated", "in_progress", "untreated"]);
    expect(items.map((i) => i.resolvedAt)).toEqual(["2026-12-01T11:00:00Z", null, null, null]);
  });

  it("treats a report as seen once the city opened it or started handling", () => {
    expect(items.map((i) => i.seenByCity)).toEqual([true, true, true, false]);
  });

  it("summarises counts, unseen reports and the average handling time", () => {
    expect(summarize(items)).toEqual({ counts: { untreated: 2, in_progress: 1, handled: 1 }, unseen: 1, averageMs: 60 * 60_000 });
    expect(summarize([])).toMatchObject({ unseen: 0, averageMs: null });
    expect(byCity(items)).toMatchObject([{ code: "0000000001", total: 4 }]);
  });

  it("counts reports per hour, ending now", () => {
    const buckets = perHour(items, new Date("2026-12-01T10:30:00Z"), 24);
    expect(buckets).toHaveLength(24);
    expect(buckets.at(-1)!.count).toBe(1);
    expect(buckets.reduce((s, b) => s + b.count, 0)).toBe(4);
  });

  it("lists the most severe and longest waiting first", () => {
    const open = items.filter((i) => i.state !== "handled").map((i, n) => ({ ...i, reportedSeverity: (n === 0 ? 2 : 4) as 2 | 4 }));
    expect(sortItems(open).map((i) => i.titleHe)).toEqual(["unlinked", "contained", "open"]);
  });
});

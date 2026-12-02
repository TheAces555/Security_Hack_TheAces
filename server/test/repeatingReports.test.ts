import { describe, expect, it } from "vitest";
import { findRepeatingTrends, type RepeatingInput } from "@ccc/shared";

let seq = 0;
const at = (hhmm: string, ss = "00") => `2026-12-02T${hhmm}:${ss}.000Z`;
const DAY = Date.parse(at("00:00"));
const r = (hhmm: string, event_type: RepeatingInput["event_type"], domain: RepeatingInput["domain"] = null): RepeatingInput => ({
  id: `r${++seq}`,
  title_he: `דיווח ${seq}`,
  incident_id: `i${seq}`,
  created_at: at(hhmm),
  event_type,
  domain,
});
const times = (t: { reports: RepeatingInput[] }) => t.reports.map((x) => x.created_at);

describe("findRepeatingTrends (3+ reports of one type within 15 minutes, any time today)", () => {
  it("puts a type in the trend when a report is followed by 2 more of its type within 15 minutes, listing them newest first", () => {
    const trends = findRepeatingTrends([r("10:06", "POWER"), r("10:00", "POWER"), r("10:14", "POWER")], DAY);
    expect(trends).toHaveLength(1);
    expect(trends[0]).toMatchObject({ typeKey: "POWER", typeHe: "חשמל" });
    expect(times(trends[0]!)).toEqual([at("10:14"), at("10:06"), at("10:00")]);
    expect(trends[0]!.reports[0]).toMatchObject({ title_he: expect.any(String), incident_id: expect.any(String) });
  });

  it("stays in the trend for the rest of the day, not only for 15 minutes", () => {
    expect(findRepeatingTrends([r("08:00", "WATER"), r("08:05", "WATER"), r("08:10", "WATER")], DAY)).toHaveLength(1);
  });

  it("window is 15 minutes from the report that opened it: exactly 15 counts, one second more does not", () => {
    expect(findRepeatingTrends([r("10:00", "WATER"), r("10:07", "WATER"), r("10:15", "WATER")], DAY)).toHaveLength(1);
    const late = { ...r("10:15", "WATER"), created_at: at("10:15", "01") };
    expect(findRepeatingTrends([r("10:00", "WATER"), r("10:07", "WATER"), late], DAY)).toHaveLength(0);
  });

  it("does not chain: short gaps but 25 minutes from first to last is not repeating", () => {
    expect(findRepeatingTrends([r("10:00", "WATER"), r("10:12", "WATER"), r("10:25", "WATER")], DAY)).toHaveLength(0);
  });

  it("every report opens its own window", () => {
    // 10:00's window holds only 10:14; 10:14's window holds 10:20 and 10:25.
    const trends = findRepeatingTrends([r("10:00", "FIRE"), r("10:14", "FIRE"), r("10:20", "FIRE"), r("10:25", "FIRE")], DAY);
    expect(times(trends[0]!)).toEqual([at("10:25"), at("10:20"), at("10:14")]);
  });

  it("needs 3 reports, of the same type", () => {
    expect(findRepeatingTrends([r("10:00", "FIRE"), r("10:01", "FIRE")], DAY)).toHaveLength(0);
    expect(findRepeatingTrends([r("10:00", "CYBER"), r("10:01", "POWER"), r("10:02", "CYBER")], DAY)).toHaveLength(0);
  });

  it("lists every report of every burst of the type, but not its isolated reports", () => {
    const reports = ["09:00", "09:05", "09:10", "11:00", "12:00", "12:03", "12:06", "12:09"].map((t) => r(t, "SECURITY"));
    const trends = findRepeatingTrends(reports, DAY);
    expect(trends).toHaveLength(1);
    expect(times(trends[0]!)).toEqual(["12:09", "12:06", "12:03", "12:00", "09:10", "09:05", "09:00"].map((t) => at(t)));
  });

  it("only counts reports since `since` (start of today)", () => {
    const reports = [r("23:55", "CYBER"), r("00:02", "CYBER"), r("00:05", "CYBER")].map((x, i) => (i === 0 ? { ...x, created_at: "2026-12-01T23:55:00.000Z" } : x));
    expect(findRepeatingTrends(reports, DAY)).toHaveLength(0);
  });

  it("only counts reports up to `until` when a range has an end", () => {
    const reports = ["10:00", "10:05", "10:10"].map((t) => r(t, "WATER"));
    expect(findRepeatingTrends(reports, DAY, Date.parse(at("10:10")))).toHaveLength(1);
    expect(findRepeatingTrends(reports, DAY, Date.parse(at("10:09")))).toHaveLength(0);
  });

  it("orders types by their latest report, newest first", () => {
    const reports = [...["09:00", "09:01", "09:02"].map((t) => r(t, "WATER")), ...["11:00", "11:01", "11:02"].map((t) => r(t, "FIRE"))];
    expect(findRepeatingTrends(reports, DAY).map((t) => t.typeKey)).toEqual(["FIRE", "WATER"]);
  });

  it("treats a legacy domain-only report as the matching type", () => {
    const trends = findRepeatingTrends([r("10:20", "CYBER"), r("10:22", null, "CYBER"), r("10:24", "CYBER")], DAY);
    expect(trends[0]).toMatchObject({ typeKey: "CYBER" });
    expect(trends[0]!.reports).toHaveLength(3);
  });

  it("labels a legacy domain with no matching type by its domain", () => {
    const trends = findRepeatingTrends(["10:20", "10:22", "10:24"].map((t) => r(t, null, "EMERGENCY")), DAY);
    expect(trends[0]).toMatchObject({ typeKey: "DOMAIN:EMERGENCY", typeHe: "חירום" });
  });
});

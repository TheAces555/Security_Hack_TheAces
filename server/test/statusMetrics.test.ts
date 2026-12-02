import { STATUS_FROM_DB, STATUS_TO_DB } from "../../client/src/features/status/data/live";
import { describe, expect, it } from "vitest";
import { averageResponseTime, computeSummary, formatDuration } from "../../client/src/features/status/utils/summary.ts";
import type { CrisisEvent } from "../../client/src/features/status/types.ts";
import { scoreFromReportedSeverity } from "../src/analysis/pipeline.ts";
import { REPORTED_SEVERITIES, riskLevel } from "@ccc/shared";

const now = new Date(2026, 11, 1, 15, 0); // local time
const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).toISOString();
const ev = (createdAt: string, status: CrisisEvent["status"], resolvedAt: string | null = null): CrisisEvent => ({
  id: createdAt + status, ref: "x", cityCode: "0000000001", title: "t", category: "c", severity: "critical", status,
  deptCode: null, location: "", createdAt, resolvedAt, updatedAt: createdAt, linkedReportIds: [], hasUnseen: false, unseenReportIds: [],
});

describe("today's total", () => {
  it("counts only incidents received since 00:00, while status cards count all", () => {
    const s = computeSummary([ev(at(1, 0, 0), "received"), ev(at(1, 9), "resolved", at(1, 10)), ev(new Date(2026, 10, 30, 23, 59).toISOString(), "received")], now);
    expect(s).toEqual({ total: 2, critical: 2, inProgress: 0, received: 2, resolved: 1 });
  });
});

describe("status cards", () => {
  it("shows an old contained (CONTAINED) incident as in progress: only התקבל / בטיפול / טופל remain", () => {
    expect(STATUS_FROM_DB.CONTAINED).toBe("in_progress");
    expect(Object.values(STATUS_TO_DB)).toEqual(["OPEN", "IN_TREATMENT", "RESOLVED"]);
  });
});

describe("average response time", () => {
  it("is the sum of handling times divided by the number of today's resolved incidents", () => {
    const r = averageResponseTime(
      [
        ev(at(1, 9), "resolved", at(1, 9, 30)),
        ev(at(1, 10), "resolved", at(1, 11, 30)),
        ev(at(1, 11), "in_progress"),
        ev(new Date(2026, 10, 30, 8).toISOString(), "resolved", at(1, 12)), // received yesterday
        ev(at(1, 12), "resolved", null), // no resolution time recorded
      ],
      now,
    );
    expect(r).toEqual({ averageMs: 60 * 60_000, count: 2 });
  });
  it("is null with nothing to measure", () => {
    expect(averageResponseTime([ev(at(1, 9), "received")], now)).toBeNull();
  });
  it("formats durations", () => {
    expect([20_000, 12 * 60_000, 60 * 60_000, 125 * 60_000].map(formatDuration)).toEqual(["פחות מדקה", "12 דק׳", "1 שע׳", "2 שע׳ 5 דק׳"]);
  });
});

describe("reported severity → level", () => {
  it("shows each choice at the level that was chosen", () => {
    expect(REPORTED_SEVERITIES.map((s) => riskLevel(scoreFromReportedSeverity(s)))).toEqual(["low", "low", "medium", "high", "critical"]);
  });
});

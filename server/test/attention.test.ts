import { describe, expect, it } from "vitest";
import type { CrisisEvent } from "../../client/src/features/status/types.ts";
import { ATTENTION_AFTER_MS, needsAttention } from "../../client/src/features/status/utils/attention.ts";

const NOW = Date.parse("2026-12-02T10:30:00.000Z");
const minutesAgo = (m: number, s = 0) => new Date(NOW - m * 60_000 - s * 1000).toISOString();
let seq = 0;
const ev = (over: Partial<CrisisEvent>): CrisisEvent => ({
  id: `e${++seq}`, ref: `E${seq}`, cityCode: "0000000001", title: "אירוע", category: "חשמל",
  severity: "high", status: "received", deptCode: null, location: "", createdAt: minutesAgo(20),
  resolvedAt: null, updatedAt: minutesAgo(20), linkedReportIds: [], hasUnseen: false, unseenReportIds: [],
  hasOpenContradiction: false, ...over,
});
const ids = (events: CrisisEvent[]) => needsAttention(events, NOW).map((e) => e.id);

describe("needsAttention (high/critical, not handled 15 minutes after it was received)", () => {
  it("uses a 15-minute grace period", () => expect(ATTENTION_AFTER_MS).toBe(15 * 60_000));

  it("shows a high or critical event still waiting 15 minutes after it was received", () => {
    const high = ev({ severity: "high" });
    const critical = ev({ severity: "critical" });
    expect(ids([high, critical])).toEqual([critical.id, high.id]);
  });

  it("orders critical first, then the one waiting longest", () => {
    const newer = ev({ severity: "high", createdAt: minutesAgo(20) });
    const older = ev({ severity: "high", createdAt: minutesAgo(50) });
    const critical = ev({ severity: "critical", createdAt: minutesAgo(16) });
    expect(ids([newer, older, critical])).toEqual([critical.id, older.id, newer.id]);
  });

  it("hides it during its first 15 minutes; exactly 15 minutes shows it", () => {
    expect(ids([ev({ createdAt: minutesAgo(14, 59) })])).toEqual([]);
    const due = ev({ createdAt: minutesAgo(15) });
    expect(ids([due])).toEqual([due.id]);
  });

  it("hides an event someone started handling, whenever they did", () => {
    expect(ids([ev({ status: "in_progress" }), ev({ status: "monitoring" }), ev({ status: "resolved" })])).toEqual([]);
  });

  it("ignores medium, low and unscored events however long they wait", () => {
    expect(ids([ev({ severity: "medium" }), ev({ severity: "low" }), ev({ severity: "unknown" })])).toEqual([]);
  });

  it("counts from when the event was received, not from its last update", () => {
    const e = ev({ createdAt: minutesAgo(40), updatedAt: minutesAgo(1) });
    expect(ids([e])).toEqual([e.id]);
  });
});

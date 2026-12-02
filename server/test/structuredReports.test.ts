import { beforeEach, describe, expect, it, vi } from "vitest";
import { REPORT_EVENT_TYPES, reportCategory, type Report } from "@ccc/shared";
import { ingestPayloadSchema, ingestReport } from "../src/ingestion/ingest.ts";
import { toReportPayload } from "../../client/src/features/status/data/live.ts";
import type { NewEventInput } from "../../client/src/features/status/types.ts";
import { validateNewEvent } from "../../client/src/features/status/utils/validation.ts";

const mocks = vi.hoisted(() => ({
  from: vi.fn(), rpc: vi.fn(), agencyMayAccessCity: vi.fn(), audit: vi.fn(), onIncidentCreated: vi.fn(),
}));

vi.mock("../src/core/db.ts", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/core/db.ts")>(), db: () => ({ from: mocks.from, rpc: mocks.rpc }),
}));
vi.mock("../src/core/auth.ts", () => ({ agencyMayAccessCity: mocks.agencyMayAccessCity }));
vi.mock("../src/core/audit.ts", () => ({ audit: mocks.audit }));
vi.mock("../src/handling/hooks.ts", () => ({ onIncidentCreated: mocks.onIncidentCreated, onIncidentDomainsChanged: vi.fn() }));

const city = { kind: "city", city: { cityId: "city-a", cityCode: "0000000001", userId: "operator", role: "city_operator" } } as const;
const agency = { kind: "agency", agency: { agencyId: "agency-a", via: "key", keyId: "key-a" } } as const;
const form: Omit<NewEventInput, "cityCode"> = {
  title: "הפסקת חשמל", eventType: "POWER", attackType: "", severity: null, location: "", occurredAt: "",
  reportedStatus: "", reportedSource: "", verificationLevel: "", impactValue: "", impactUnit: "", affectedServices: [],
};

describe("report form and API contract", () => {
  it.each(REPORT_EVENT_TYPES)("accepts a description-free %s report", (eventType) => {
    const values = { ...form, eventType };
    expect(validateNewEvent(values)).toEqual({});
    expect(ingestPayloadSchema.parse(toReportPayload(values))).toMatchObject({
      eventType, occurredAt: null, reportedSeverity: null, attackType: null, verificationLevel: null,
      impact: { value: null, unit: null },
    });
    expect(toReportPayload(values).descriptionHe).toBeUndefined();
  });

  it("uses an ISO timestamp and keeps zero and independent units", () => {
    const payload = toReportPayload({ ...form, occurredAt: "2025-08-01T13:30", impactValue: "0", impactUnit: "PEOPLE" });
    expect(payload.occurredAt).toBe(new Date(2025, 7, 1, 13, 30).toISOString());
    expect(ingestPayloadSchema.parse(payload)).toMatchObject({ impact: { value: 0, unit: "PEOPLE" } });
    expect(ingestPayloadSchema.parse(toReportPayload({ ...form, impactUnit: "PEOPLE" }))).toMatchObject({ impact: { value: null, unit: "PEOPLE" } });
    expect(ingestPayloadSchema.parse(toReportPayload({ ...form, impactValue: "1.5" }))).toMatchObject({ impact: { value: 1.5, unit: null } });
  });

  it("sends a documented denominator in the structured claim consumed by MCDM", () => {
    const values = { ...form, impactValue: "30", impactUnit: "PEOPLE" as const, impactBasis: "אגף א׳", impactBasisTotal: "100" };
    expect(validateNewEvent(values)).toEqual({});
    expect(ingestPayloadSchema.parse(toReportPayload(values))).toMatchObject({
      impact: { value: 30, unit: "PEOPLE", basis: "אגף א׳" }, claims: { "impact.basis_total": 100 },
    });
    expect(validateNewEvent({ ...values, impactBasisTotal: "20" })).toHaveProperty("impactBasisTotal");
    expect(validateNewEvent({ ...values, impactBasis: "" })).toHaveProperty("impactBasisTotal");
    expect(toReportPayload({ ...values, impactUnit: "PERCENT" })).not.toHaveProperty("claims");
  });

  it("drops hidden attack type and validates malformed or future times and impact values", () => {
    expect(toReportPayload({ ...form, attackType: "כופר" }).attackType).toBeNull();
    expect(toReportPayload({ ...form, eventType: "CYBER", attackType: "כופר" }).attackType).toBe("כופר");
    expect(validateNewEvent({ ...form, occurredAt: "2025-02-30T09:00", impactValue: "1.5", impactUnit: "PEOPLE" })).toHaveProperty("occurredAt");
    expect(validateNewEvent({ ...form, impactValue: "1.5", impactUnit: "PEOPLE" })).toHaveProperty("impactValue");
    expect(validateNewEvent({ ...form, occurredAt: "2999-01-01T10:00" })).toHaveProperty("occurredAt");
  });

  it.each([
    { attackType: "כופר" }, { claims: { attack_type: "כופר" } }, { domain: "CYBER" },
    { verificationLevel: "VERIFIED" }, { confidence: 1 }, { city_id: "another-city" },
    { status: "RESOLVED" }, { reported_ai_demo: true }, { lat: 31 }, { occurredAt: "2999-01-01T10:00:00Z" },
    { impact: { value: -1 } }, { impact: { value: 101, unit: "PERCENT" } }, { impact: { value: 1.5, unit: "HOUSEHOLDS" } },
  ])("rejects invalid or server-managed fields %j", (extra) => {
    expect(ingestPayloadSchema.safeParse({ titleHe: "דיווח", eventType: "WATER", ...extra }).success).toBe(false);
  });
});

describe("structured report persistence and fusion", () => {
  let reportRow: Record<string, unknown>;
  let incidentRow: Record<string, unknown>;
  let loadServices: ReturnType<typeof vi.fn>;
  let linked: boolean;

  beforeEach(() => {
    vi.resetAllMocks();
    reportRow = {};
    incidentRow = {};
    linked = false;
    const result = (data: unknown) => ({ data, error: null });
    const insert = (data: unknown) => ({ select: () => ({ single: async () => result(data) }) });
    loadServices = vi.fn(async () => result([{ key: "water_supply" }, { key: "power_grid" }]));
    mocks.from.mockImplementation((table: string) => {
      if (table === "reports") return {
        insert: (row: typeof reportRow) => {
          if (row.external_report_id && row.external_report_id === reportRow.external_report_id) {
            return { select: () => ({ single: async () => ({ data: null, error: { code: "23505", message: "duplicate" } }) }) };
          }
          reportRow = row;
          return insert({ id: "report-1" });
        },
        select: () => ({ eq: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => result({ id: "report-1", ...reportRow }) }) }) }) }),
      };
      if (table === "incidents") return {
        insert: (row: typeof incidentRow) => { incidentRow = row; return insert({ id: "incident-1", ...row }); },
      };
      if (table === "service_nodes") return { select: () => ({ eq: loadServicesForCity }) };
      if (table === "agencies") return { select: () => ({ eq: () => ({ maybeSingle: async () => result({ default_confidence: .65 }) }) }) };
      throw new Error(`Unexpected table ${table}`);
    });
    mocks.rpc.mockImplementation(async (routine: string, args: Record<string, unknown>) => {
      if (routine === "get_report_fusion_snapshot") return result({ revision: Number(linked), peers: [], incidents: [],
        report: { id: "report-1", incident_id: linked ? "incident-1" : null, ...reportRow } });
      incidentRow = { city_id: args.p_city, domains: reportRow.domain ? [reportRow.domain] : [], risk_score: args.p_new_risk };
      linked = true;
      return result({ outcome: "linked", created: true, incident: incidentRow, newDomains: [] });
    });
    function loadServicesForCity(column: string, value: string) {
      expect(column).toBe("city_id");
      expect(value).toBe(city.city.cityId);
      return { in: loadServices };
    }
  });

  it("persists only known facts and keeps reported resolution separate from municipal handling", async () => {
    await expect(ingestReport(city, "untrusted-city-code", { titleHe: "אירוע אחר", eventType: "OTHER", reportedStatus: "RESOLVED" })).resolves.toEqual({ reportId: "report-1", isDuplicate: false });
    expect(reportRow).toMatchObject({
      city_id: city.city.cityId, event_type: "OTHER", domain: null, source_channel: "MANUAL",
      submitted_by: city.city.userId, occurred_at: null, reported_severity: null, reported_status: "RESOLVED",
      reported_source: null, verification_level: null, impact_value: null, impact_unit: null, description_he: "",
    });
    expect(incidentRow).toMatchObject({ city_id: city.city.cityId, domains: [], risk_score: null });
    expect(incidentRow).not.toHaveProperty("status");
  });

  it("does not call an AI service when the city submits a description-free structured report", async () => {
    const send = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Unexpected call during intake"));
    try {
      await expect(ingestReport(city, city.city.cityCode, { titleHe: "דיווח מובנה", eventType: "WATER" }))
        .resolves.toMatchObject({ reportId: "report-1", isDuplicate: false });
      expect(send).not.toHaveBeenCalled();
    } finally { send.mockRestore(); }
  });

  it("scopes agency services, provenance and permissions to the authorised city", async () => {
    mocks.agencyMayAccessCity.mockResolvedValue({ cityId: city.city.cityId });
    await ingestReport(agency, city.city.cityCode, {
      titleHe: "מים", eventType: "WATER", affectedAssetKeys: ["water_supply", "power_grid", "not-in-city"],
      reportedSource: "FIELD_TEAM", verificationLevel: "REPORTED", claims: { verified: true },
      reportedSeverity: 4, impact: { value: 0, unit: "HOUSEHOLDS" }, descriptionHe: "נתוני תרגיל",
    });
    expect(mocks.agencyMayAccessCity).toHaveBeenCalledWith("agency-a", city.city.cityCode);
    expect(loadServices).toHaveBeenCalledWith("key", ["water_supply", "power_grid", "not-in-city"]);
    expect(reportRow).toMatchObject({ agency_id: "agency-a", source_channel: "API", confidence: .65,
      reported_source: "FIELD_TEAM", verification_level: "REPORTED", domain: "INFRASTRUCTURE",
      impact_value: 0, affected_asset_keys: ["water_supply", "power_grid"] });
    expect(incidentRow).toMatchObject({ risk_score: null, domains: ["INFRASTRUCTURE"] });
  });

  it("denies an agency without access before touching operational tables", async () => {
    mocks.agencyMayAccessCity.mockResolvedValue(null);
    await expect(ingestReport(agency, "0000000002", { titleHe: "שריפה", eventType: "FIRE" })).rejects.toMatchObject({ status: 403 });
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("rejects a direct internal incident ID from an external agency", async () => {
    mocks.agencyMayAccessCity.mockResolvedValue({ cityId: city.city.cityId });
    await expect(ingestReport(agency, city.city.cityCode, { titleHe: "דיווח", eventType: "WATER",
      relatedIncidentId: "75000000-1234-4b00-b023-100000000002" })).rejects.toMatchObject({ status: 403, code: "RELATED_INCIDENT_NOT_ALLOWED" });
    expect(mocks.from).not.toHaveBeenCalledWith("reports");
  });

  it("accepts the legacy payload and preserves existing cyber categories", async () => {
    await ingestReport(city, city.city.cityCode, { domain: "CYBER", titleHe: "דיווח קודם", occurredAt: "2025-07-01T14:00:00Z", reportedSeverity: 3, claims: { attack_type: "כופר" } });
    expect(reportRow).toMatchObject({ event_type: null, attack_type: null, claims: { attack_type: "כופר" }, reported_severity: 3 });
    expect(reportCategory(reportRow as unknown as Report, ["CYBER"])).toBe("כופר");
    expect(incidentRow).toMatchObject({ risk_score: null, domains: ["CYBER"] });
  });

  it("reuses the original report after a failed processing attempt and never repeats a committed link", async () => {
    const body = { titleHe: "הפסקת חשמל", eventType: "POWER", externalReportId: "meter-9" };
    mocks.rpc.mockImplementationOnce(async () => ({ data: null, error: { message: "temporary failure" } }));
    await expect(ingestReport(city, city.city.cityCode, body)).rejects.toThrow("temporary failure");
    await expect(ingestReport(city, city.city.cityCode, body)).resolves.toEqual({ reportId: "report-1", isDuplicate: true });
    await expect(ingestReport(city, city.city.cityCode, { ...body })).resolves.toEqual({ reportId: "report-1", isDuplicate: true });
    expect(mocks.rpc.mock.calls.filter(([routine]) => routine === "commit_report_fusion")).toHaveLength(1);
    await expect(ingestReport(city, city.city.cityCode, { ...body, titleHe: "אירוע אחר" })).rejects.toMatchObject({ status: 409, code: "REPORT_ID_REUSED" });
  });
});

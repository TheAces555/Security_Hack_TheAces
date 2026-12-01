/**
 * Single entry point for new reports. OWNER: Team A.
 * Used by POST /api/v1/reports (agencies), the agency portal, the manual form and the simulator.
 * Validates the payload, resolves the city from the caller's identity (agencies: only cities that
 * authorised them), registers the report idempotently, audits the submission, then calls processReport.
 */
import { z } from "zod";
import {
  DOMAINS, REPORT_EVENT_DOMAIN, REPORT_EVENT_TYPES, REPORT_IMPACT_UNITS, REPORTED_EVENT_STATUSES,
  REPORTED_SEVERITIES, REPORTED_SOURCES, REPORTED_VERIFICATION_LEVELS, isValidImpactValue, type ReportReceipt, type SourceChannel,
} from "@ccc/shared";
import { processReport } from "../analysis/pipeline.ts";
import { audit } from "../core/audit.ts";
import type { AgencyIdentity, CityIdentity } from "../core/auth.ts";
import { agencyMayAccessCity } from "../core/auth.ts";
import { db, must } from "../core/db.ts";
import { HttpError, notFound, validate } from "../core/errors.ts";
import { registerReport, submissionDigest } from "./registerReport.ts";

export type IngestIdentity =
  | { kind: "agency"; agency: AgencyIdentity }
  | { kind: "city"; city: CityIdentity }
  | { kind: "simulator"; cityId: string };

const claimValue = z.union([z.string().max(200), z.number().finite(), z.boolean()]);
const occurredAt = z.iso.datetime({ offset: true })
  .refine((value) => !value.startsWith("0000-"), { message: "Invalid year" })
  .refine((value) => Date.parse(value) <= Date.now() + 5 * 60_000, { message: "occurredAt is in the future" });
const reportedSeverity = z.literal(REPORTED_SEVERITIES);
const externalId = z.string().trim().min(1).max(128);
const baseReport = z.strictObject({
  titleHe: z.string().trim().min(1).max(200),
  externalReportId: externalId.optional(),
  externalEventId: externalId.optional(),
  relatedIncidentId: z.uuid().optional(),
  observedAt: occurredAt.nullish(),
  descriptionHe: z.string().trim().max(4000).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  areaName: z.string().trim().max(200).optional(),
  affectedAssetKeys: z.array(z.string().max(100)).max(50).optional(),
  claims: z.record(z.string().max(100), claimValue).optional(),
});

/** Strict: unknown fields are rejected, so a client cannot smuggle city_id or incident_id in. */
export const ingestPayloadSchema = z.union([
  baseReport.extend({
    domain: z.enum(DOMAINS),
    occurredAt,
    reportedSeverity,
  }),
  baseReport.extend({
    eventType: z.enum(REPORT_EVENT_TYPES),
    domain: z.enum(DOMAINS).nullish(),
    areaName: z.string().trim().max(200).nullish(),
    attackType: z.string().trim().min(1).max(200).nullish(),
    occurredAt: occurredAt.nullish(),
    reportedSeverity: reportedSeverity.nullish(),
    reportedStatus: z.enum(REPORTED_EVENT_STATUSES).nullish(),
    reportedSource: z.enum(REPORTED_SOURCES).nullish(),
    verificationLevel: z.enum(REPORTED_VERIFICATION_LEVELS).nullish(),
    impact: z.strictObject({ value: z.number().nullish(), unit: z.enum(REPORT_IMPACT_UNITS).nullish(), basis: z.string().trim().min(1).max(200).nullish() }).nullish(),
  }).superRefine((p, ctx) => {
    if (p.domain !== undefined && p.domain !== REPORT_EVENT_DOMAIN[p.eventType]) {
      ctx.addIssue({ code: "custom", path: ["domain"], message: "Domain does not match event type" });
    }
    if (p.attackType != null && p.eventType !== "CYBER") {
      ctx.addIssue({ code: "custom", path: ["attackType"], message: "Attack type is only allowed for cyber incidents" });
    }
    if (p.claims && Object.hasOwn(p.claims, "attack_type")) {
      ctx.addIssue({ code: "custom", path: ["claims", "attack_type"], message: "Use attackType for structured reports" });
    }
    if ((p.lat === undefined) !== (p.lng === undefined)) {
      ctx.addIssue({ code: "custom", path: ["lat"], message: "A map pin requires both coordinates" });
    }
    if (p.impact?.value != null && !isValidImpactValue(p.impact.value, p.impact.unit)) {
      ctx.addIssue({ code: "custom", path: ["impact", "value"], message: "Invalid impact value for the selected unit" });
    }
  }),
]).refine((p) => Object.keys(p.claims ?? {}).length <= 30, { message: "Too many claims", path: ["claims"] });

/** Agency users submit through the portal; API keys are machine submissions. */
const channelOf = (identity: IngestIdentity): SourceChannel =>
  identity.kind === "agency" ? (identity.agency.via === "user" ? "PORTAL" : "API") : identity.kind === "city" ? "MANUAL" : "SIMULATOR";

/** One message for unknown city and missing access, so codes cannot be probed. */
const noAccess = () => new HttpError(403, "CITY_NOT_AUTHORIZED", "This agency may not report to that city");

export async function ingestReport(identity: IngestIdentity, cityCode: string, rawPayload: unknown): Promise<ReportReceipt> {
  const payload = validate(ingestPayloadSchema, rawPayload);
  const structured = "eventType" in payload ? payload : null;

  // The city always comes from the identity; for agencies the code is an address checked against access.
  let cityId: string;
  let agencyId: string | null = null;
  let confidence = 1;
  if (identity.kind === "agency") {
    agencyId = identity.agency.agencyId;
    const access = await agencyMayAccessCity(agencyId, cityCode);
    if (!access) {
      await audit({
        actorType: identity.agency.via === "key" ? "AGENCY_KEY" : "AGENCY_USER",
        actorId: identity.agency.keyId ?? identity.agency.userId ?? agencyId,
        action: "report.submit",
        cityCode,
        success: false,
        details: { reason: "no city access" },
      });
      throw noAccess();
    }
    cityId = access.cityId;
    const { data: agency } = await db().from("agencies").select("default_confidence").eq("id", agencyId).maybeSingle<{ default_confidence: number }>();
    confidence = agency?.default_confidence ?? 0.7;
  } else if (identity.kind === "city") {
    cityId = identity.city.cityId;
  } else {
    cityId = identity.cityId;
  }

  if (payload.relatedIncidentId) {
    if (identity.kind !== "city") throw new HttpError(403, "RELATED_INCIDENT_NOT_ALLOWED", "Only city users can reference an internal incident");
    const target = must(await db().from("incidents").select("id").eq("city_id", cityId).eq("id", payload.relatedIncidentId).maybeSingle(),
      "ingestReport: validate related incident");
    if (!target) throw notFound("No such incident in this city");
  }

  // Keep only asset keys that exist in this city.
  let assetKeys: string[] = [];
  if (payload.affectedAssetKeys?.length) {
    const nodes = must(
      await db().from("service_nodes").select("key").eq("city_id", cityId).in("key", payload.affectedAssetKeys),
      "ingestReport: service nodes",
    ) as { key: string }[];
    assetKeys = nodes.map((n) => n.key);
  }

  const source = identity.kind === "agency" ? `agency:${identity.agency.agencyId}`
    : identity.kind === "city" ? `user:${identity.city.userId}` : "simulator";
  const channel = channelOf(identity);
  const digest = payload.externalReportId ? submissionDigest(payload) : null;
  const receipt = await registerReport(cityId, source, payload.externalReportId, digest, {
    agency_id: agencyId,
    submitted_by: identity.kind === "city" ? identity.city.userId : identity.kind === "agency" ? (identity.agency.userId ?? null) : null,
    source_channel: channel,
    occurred_at: payload.occurredAt ?? null,
    observed_at: payload.observedAt ?? null,
    external_event_id: payload.externalEventId ?? null,
    related_incident_id: payload.relatedIncidentId ?? null,
    domain: structured ? REPORT_EVENT_DOMAIN[structured.eventType] : payload.domain,
    event_type: structured?.eventType ?? null,
    attack_type: structured?.attackType ?? null,
    reported_status: structured?.reportedStatus ?? null,
    reported_source: structured?.reportedSource ?? null,
    verification_level: structured?.verificationLevel ?? null,
    impact_value: structured?.impact?.value ?? null,
    impact_unit: structured?.impact?.unit ?? null,
    impact_basis: structured?.impact?.basis ?? null,
    title_he: payload.titleHe,
    description_he: payload.descriptionHe ?? "",
    lat: payload.lat ?? null,
    lng: payload.lng ?? null,
    area_name: structured ? structured.areaName || null : payload.areaName ?? null,
    affected_asset_keys: assetKeys,
    reported_severity: payload.reportedSeverity ?? null,
    claims: payload.claims ?? {},
    confidence,
    // A report the city entered itself has been seen by the city.
    seen_by_city: identity.kind === "city",
  });

  await audit({
    actorType: identity.kind === "city" ? "CITY_USER" : identity.kind === "agency" ? (identity.agency.via === "key" ? "AGENCY_KEY" : "AGENCY_USER") : "SYSTEM",
    actorId: identity.kind === "city" ? identity.city.userId : identity.kind === "agency" ? (identity.agency.keyId ?? identity.agency.userId ?? null) : null,
    action: "report.submit",
    cityCode: identity.kind === "city" ? identity.city.cityCode : cityCode,
    cityId,
    success: true,
    details: { reportId: receipt.reportId, channel, duplicateSubmission: receipt.isDuplicate },
  });
  await processReport(cityId, receipt.reportId);
  return receipt;
}

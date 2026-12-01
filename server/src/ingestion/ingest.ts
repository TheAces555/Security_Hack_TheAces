/**
 * Single entry point for new reports. OWNER: Team A.
 * Used by POST /api/v1/reports (agencies), the agency portal, the manual form and the simulator.
 * Validates the payload, resolves the city from the caller's identity (agencies: only cities that
 * authorised them), inserts the report, audits the submission, then calls processReport.
 */
import { z } from "zod";
import { DOMAINS, type Domain, type ReportClaims, type SourceChannel } from "@ccc/shared";
import { processReport } from "../analysis/pipeline.ts";
import { audit } from "../core/audit.ts";
import type { AgencyIdentity, CityIdentity } from "../core/auth.ts";
import { agencyMayAccessCity } from "../core/auth.ts";
import { db, must } from "../core/db.ts";
import { HttpError, validate } from "../core/errors.ts";
import { addTimeline } from "../core/timeline.ts";

export type IngestIdentity =
  | { kind: "agency"; agency: AgencyIdentity }
  | { kind: "city"; city: CityIdentity }
  | { kind: "simulator"; cityId: string };

export interface IngestPayload {
  occurredAt: string;
  domain: Domain;
  titleHe: string;
  descriptionHe?: string;
  lat?: number;
  lng?: number;
  areaName?: string;
  affectedAssetKeys?: string[];
  reportedSeverity: 1 | 2 | 3 | 4 | 5;
  claims?: ReportClaims;
}

const claimValue = z.union([z.string().max(200), z.number().finite(), z.boolean()]);

/** Strict: unknown fields are rejected, so a client cannot smuggle city_id or incident_id in. */
export const ingestPayloadSchema = z
  .object({
    occurredAt: z.iso.datetime({ offset: true }),
    domain: z.enum(DOMAINS),
    titleHe: z.string().trim().min(1).max(200),
    descriptionHe: z.string().trim().max(4000).optional(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
    areaName: z.string().trim().max(200).optional(),
    affectedAssetKeys: z.array(z.string().max(100)).max(50).optional(),
    reportedSeverity: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
    claims: z.record(z.string().max(100), claimValue).optional(),
  })
  .strict()
  .refine((p) => Object.keys(p.claims ?? {}).length <= 30, { message: "Too many claims", path: ["claims"] })
  // Allow a few minutes of clock skew; an attack cannot have happened in the future.
  .refine((p) => Date.parse(p.occurredAt) <= Date.now() + 5 * 60_000, { message: "occurredAt is in the future", path: ["occurredAt"] });

/** Agency users submit through the portal; API keys are machine submissions. */
const channelOf = (identity: IngestIdentity): SourceChannel =>
  identity.kind === "agency" ? (identity.agency.via === "user" ? "PORTAL" : "API") : identity.kind === "city" ? "MANUAL" : "SIMULATOR";

/** One message for unknown city and missing access, so codes cannot be probed. */
const noAccess = () => new HttpError(403, "CITY_NOT_AUTHORIZED", "This agency may not report to that city");

export async function ingestReport(identity: IngestIdentity, cityCode: string, rawPayload: unknown): Promise<{ reportId: string }> {
  const payload = validate(ingestPayloadSchema, rawPayload);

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

  // Keep only asset keys that exist in this city.
  let assetKeys: string[] = [];
  if (payload.affectedAssetKeys?.length) {
    const nodes = must(
      await db().from("service_nodes").select("key").eq("city_id", cityId).in("key", payload.affectedAssetKeys),
      "ingestReport: service nodes",
    ) as { key: string }[];
    assetKeys = nodes.map((n) => n.key);
  }

  const report = must(
    await db()
      .from("reports")
      .insert({
        city_id: cityId,
        agency_id: agencyId,
        submitted_by: identity.kind === "city" ? identity.city.userId : identity.kind === "agency" ? (identity.agency.userId ?? null) : null,
        source_channel: channelOf(identity),
        occurred_at: payload.occurredAt,
        domain: payload.domain,
        title_he: payload.titleHe,
        description_he: payload.descriptionHe ?? "",
        lat: payload.lat ?? null,
        lng: payload.lng ?? null,
        area_name: payload.areaName ?? null,
        affected_asset_keys: assetKeys,
        reported_severity: payload.reportedSeverity,
        claims: payload.claims ?? {},
        confidence,
        // A report the city entered itself has been seen by the city.
        seen_by_city: identity.kind === "city",
      })
      .select("id")
      .single(),
    "ingestReport: insert",
  ) as { id: string };

  await audit({
    actorType: identity.kind === "city" ? "CITY_USER" : identity.kind === "agency" ? (identity.agency.via === "key" ? "AGENCY_KEY" : "AGENCY_USER") : "SYSTEM",
    actorId: identity.kind === "city" ? identity.city.userId : identity.kind === "agency" ? (identity.agency.keyId ?? identity.agency.userId ?? null) : null,
    action: "report.submit",
    cityCode: identity.kind === "city" ? identity.city.cityCode : cityCode,
    cityId,
    success: true,
    details: { reportId: report.id, channel: channelOf(identity) },
  });
  await addTimeline(cityId, { kind: "REPORT", textHe: `התקבל דיווח: ${payload.titleHe}`, refId: report.id });
  await processReport(cityId, report.id);
  return { reportId: report.id };
}

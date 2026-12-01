/**
 * Single entry point for new reports. OWNER: Team A.
 * Used by POST /api/v1/reports (agencies), the agency portal, the manual form and the simulator.
 * Must: validate the payload, check agency access with agencyMayAccessCity, insert the report,
 * audit the submission, then call processReport (analysis/pipeline.ts).
 */
import type { Domain, ReportClaims } from "@ccc/shared";
import type { AgencyIdentity, CityIdentity } from "../core/auth.ts";
import { HttpError } from "../core/errors.ts";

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

export async function ingestReport(_identity: IngestIdentity, _cityCode: number, _payload: IngestPayload): Promise<{ reportId: string }> {
  throw new HttpError(501, "NOT_IMPLEMENTED", "Report ingestion is not implemented yet (Team A)");
}

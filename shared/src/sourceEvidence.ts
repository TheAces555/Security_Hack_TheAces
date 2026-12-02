import { SERVICE_STATUSES, type Report } from "./types.ts";

const serviceStatuses = new Set<string>(SERVICE_STATUSES);

export interface ReportSourceEvidence {
  reportId: string;
  titleHe: string;
  channel: Report["source_channel"];
  agencyId: string | null;
  reportedSource: Report["reported_source"];
  confidence: number | null;
  verificationLevel: Report["verification_level"];
  observedAt: string | null;
  receivedAt: string;
}

export interface SourceEvidence {
  reports: ReportSourceEvidence[];
  independentSources: number;
  unknownSourceReports: number;
  corroboratedClaims: number;
}

export function reportSourceIdentity(report: Report, catalogueDemo = false): string | null {
  if (report.agency_id) return `agency:${report.agency_id}`;
  if (report.source_channel === "MANUAL" && report.submitted_by) return "municipal";
  if (catalogueDemo && report.source_channel === "SIMULATOR" && report.fusion_source === "exercise/catalog" && report.reported_source) {
    return `catalogue:${report.reported_source}`;
  }
  return null;
}

export function inspectReportEvidence(reports: readonly Report[], catalogueDemo = false): SourceEvidence {
  const groups = new Set<string>();
  const claims = new Map<string, Set<string>>();
  const entries = [];
  let unknownSourceReports = 0;
  for (const report of reports) {
    if (report.is_duplicate) continue;
    const source = reportSourceIdentity(report, catalogueDemo);
    if (source) groups.add(source);
    else unknownSourceReports++;
    const observation = report.observed_at ? Date.parse(report.observed_at) : NaN;
    if (source && Number.isFinite(observation)) {
      const structured = Object.entries(report.claims).flatMap<readonly [string, string | boolean]>(([key, value]) => {
        const normalized = key.trim().toLowerCase();
        const match = /^service\.[a-z0-9_]+\.(status|affected)$/.exec(normalized);
        if (match?.[1] === "affected" && typeof value === "boolean") return [[normalized, value] as const];
        const status = typeof value === "string" ? value.trim().toUpperCase() : "";
        return match?.[1] === "status" && serviceStatuses.has(status) ? [[normalized, status] as const] : [];
      });
      const explicitlyAffected = new Set(structured.map(([key]) => key));
      for (const key of report.affected_asset_keys) {
        if (!explicitlyAffected.has(`service.${key}.affected`)) structured.push([`service.${key}.affected`, true]);
      }
      for (const claim of structured) {
        const key = JSON.stringify([observation, ...claim]);
        const witnesses = claims.get(key) ?? new Set<string>();
        witnesses.add(source);
        claims.set(key, witnesses);
      }
    }
    entries.push({
      reportId: report.id, titleHe: report.title_he, channel: report.source_channel, agencyId: report.agency_id,
      reportedSource: report.reported_source, confidence: Number.isFinite(report.confidence) && report.confidence >= 0 && report.confidence <= 1 ? report.confidence : null,
      verificationLevel: report.verification_level, observedAt: report.observed_at, receivedAt: report.created_at,
    });
  }
  return { reports: entries.sort((a, b) => b.receivedAt.localeCompare(a.receivedAt) || a.reportId.localeCompare(b.reportId)),
    independentSources: groups.size, unknownSourceReports,
    corroboratedClaims: [...claims.values()].filter((witnesses) => witnesses.size > 1).length };
}

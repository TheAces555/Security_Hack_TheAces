import { SERVICE_STATUSES, type Report } from "@ccc/shared";
import { minuteGap, normalizeText } from "./fusion.ts";
import { fusionPolicy, type FusionPolicy } from "./fusionPolicy.ts";

export interface DetectedConflict {
  peerId: string;
  claimKey: string;
  descriptionHe: string;
}

type Value = Report["claims"][string];
const nonEvidenceKeys = new Set([
  "attack_type", "verification_level", "verified", "confidence", "status", "reported_status", "source", "reported_source",
]);
const serviceStates = new Set<string>(SERVICE_STATUSES);

function claimsOf(report: Report, serviceKeys: Set<string>) {
  const claims = new Map<string, Value>();
  const ambiguousKeys = new Set<string>();
  for (const [key, raw] of Object.entries(report.claims ?? {})) {
    const normalizedKey = key.toLowerCase().trim();
    if (!normalizedKey || nonEvidenceKeys.has(normalizedKey)) continue;
    const status = typeof raw === "string" ? raw.trim().toUpperCase() : "";
    const serviceClaim = /^service\.[a-z0-9_]+\.(status|affected)$/.exec(normalizedKey)?.[1];
    if (serviceClaim === "status" && !serviceStates.has(status)) continue;
    if (serviceClaim === "affected" && typeof raw !== "boolean") continue;
    if (typeof raw === "string" && !normalizeText(raw)) continue;
    const claimKey = serviceKeys.has(normalizedKey) && serviceStates.has(status) ? `service.${normalizedKey}.status` : normalizedKey;
    if (ambiguousKeys.has(claimKey)) continue;
    const previous = claims.get(claimKey);
    if (previous !== undefined && (typeof previous !== typeof raw || incompatible(previous, raw))) {
      claims.delete(claimKey);
      ambiguousKeys.add(claimKey);
    } else {
      claims.set(claimKey, raw);
    }
  }
  // The catalogue selection explicitly reports a positive impact. Omission makes no assertion.
  for (const key of report.affected_asset_keys) {
    const claimKey = `service.${key}.affected`;
    if (!claims.has(claimKey) && !ambiguousKeys.has(claimKey)) claims.set(claimKey, true);
  }
  return claims;
}

function incompatible(a: Value, b: Value): boolean {
  if (typeof a !== typeof b) return false;
  if (typeof a === "string" && typeof b === "string") return normalizeText(a) !== normalizeText(b);
  return a !== b;
}

function sameObservation(a: Report, b: Report, policy: FusionPolicy) {
  return a.observed_at != null && b.observed_at != null && minuteGap(a.observed_at, b.observed_at) <= policy.observationWindowMinutes;
}

/** Compares assertions about the same observed instant. It neither changes nor resolves them. */
export function detectConflicts(report: Report, peers: readonly Report[], incidentId: string, policy = fusionPolicy): DetectedConflict[] {
  const conflicts: DetectedConflict[] = [];
  for (const peer of peers) {
    if (peer.id === report.id || peer.city_id !== report.city_id || peer.incident_id !== incidentId || peer.is_duplicate) continue;
    if (!sameObservation(report, peer, policy)) continue;
    const add = (claimKey: string, descriptionHe: string) => conflicts.push({ peerId: peer.id, claimKey, descriptionHe });

    const statuses = new Set([report.reported_status, peer.reported_status]);
    if (statuses.has("ACTIVE") && (statuses.has("RESOLVED") || statuses.has("OPERATIONAL"))) {
      add("event.status", "דיווחים על אותו מועד מציינים שהאירוע פעיל ושכבר הסתיים או שהפעילות תקינה");
    }

    const basis = normalizeText(report.impact_basis ?? "");
    if (report.impact_value != null && peer.impact_value != null && report.impact_unit && report.impact_unit === peer.impact_unit
      && basis && basis === normalizeText(peer.impact_basis ?? "")) {
      const difference = Math.abs(report.impact_value - peer.impact_value);
      if (difference > policy.impactRelativeTolerance * Math.max(report.impact_value, peer.impact_value)) {
        add("event.impact", `היקפי פגיעה שונים באותה יחידת מדידה ובאותו בסיס: ${peer.impact_value} ו־${report.impact_value}`);
      }
    }

    const services = new Set([...report.affected_asset_keys, ...peer.affected_asset_keys]);
    const first = claimsOf(report, services);
    const second = claimsOf(peer, services);
    for (const [key, value] of first) {
      const other = second.get(key);
      if (other === undefined || !incompatible(value, other)) continue;
      add(`claim:${key}`, `דיווחים על אותו מועד מציגים ערכים שונים לטענה ${key}`);
    }
  }
  return conflicts.sort((a, b) => a.peerId.localeCompare(b.peerId) || a.claimKey.localeCompare(b.claimKey));
}

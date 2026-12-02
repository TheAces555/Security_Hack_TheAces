import type { Incident, Report } from "@ccc/shared";
import { fusionPolicy, type FusionPolicy } from "./fusionPolicy.ts";

export type FusionIncident = Pick<Incident, "id" | "city_id">;
export type FusionDecision = { incidentId: string | null; reasons: string[] };
type Criterion = keyof FusionPolicy["weights"];

const unknownText = new Set(["unknown", "not known", "n a", "לא ידוע", "לא ידועה"]);
export function normalizeText(value: string) {
  const normalized = value.normalize("NFKC").toLowerCase().replace(/[\p{P}\s]+/gu, " ").trim();
  return unknownText.has(normalized) ? "" : normalized;
}
export const minuteGap = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 60_000;

function attackType(report: Report) {
  if (report.domain !== "CYBER") return "";
  const value = report.attack_type ?? report.claims?.attack_type;
  return typeof value === "string" ? normalizeText(value) : "";
}

function locationSimilarity(a: Report, b: Report, maxMeters: number): number | null {
  if (a.lat != null && a.lng != null && b.lat != null && b.lng != null) {
    const radians = Math.PI / 180;
    const h = Math.sin((b.lat - a.lat) * radians / 2) ** 2
      + Math.cos(a.lat * radians) * Math.cos(b.lat * radians) * Math.sin((b.lng - a.lng) * radians / 2) ** 2;
    const meters = 2 * 6_371_000 * Math.asin(Math.sqrt(Math.min(1, h)));
    return meters > maxMeters ? -1 : 1 - meters / maxMeters;
  }
  const first = normalizeText(a.area_name ?? "");
  const second = normalizeText(b.area_name ?? "");
  return first && second ? (first === second ? 1 : -1) : null;
}

function typeSimilarity(a: Report, b: Report, policy: FusionPolicy): number | null {
  const aType = a.event_type === "OTHER" ? null : a.event_type;
  const bType = b.event_type === "OTHER" ? null : b.event_type;
  if (aType && aType === bType) return 1;
  if (!a.domain || !b.domain) return null;
  if (a.domain !== b.domain) return -1;
  if (aType && bType && aType !== "INFRASTRUCTURE" && bType !== "INFRASTRUCTURE") return -1;
  return policy.domainSimilarity;
}

function serviceSimilarity(a: Report, b: Report): number | null {
  if (!a.affected_asset_keys.length || !b.affected_asset_keys.length) return null;
  const first = new Set(a.affected_asset_keys);
  const second = new Set(b.affected_asset_keys);
  const intersection = [...second].filter((key) => first.has(key)).length;
  return intersection / (first.size + second.size - intersection);
}

function evidence(a: Report, b: Report, policy: FusionPolicy) {
  const firstAttack = attackType(a);
  const secondAttack = attackType(b);
  return {
    type: typeSimilarity(a, b, policy),
    attack: firstAttack && secondAttack ? (firstAttack === secondAttack ? 1 : -1) : null,
    location: locationSimilarity(a, b, policy.maxPinMeters),
    services: serviceSimilarity(a, b),
  };
}

function witnessMatch(a: Report, b: Report, policy: FusionPolicy) {
  const compared = evidence(a, b, policy);
  if (Object.values(compared).some((value) => value === -1)) return null;
  const knownStart = a.occurred_at != null && b.occurred_at != null;
  const delta = knownStart ? minuteGap(a.occurred_at!, b.occurred_at!) : minuteGap(a.created_at, b.created_at);
  const window = knownStart ? policy.maxStartMinutes : policy.receiptWindowMinutes;
  if (!(delta <= window)) return null;

  const place = (compared.location ?? 0) >= policy.strongLocation;
  const services = (compared.services ?? 0) > 0;
  if (!(place && services) && !((place || services) && knownStart && delta <= policy.strongStartMinutes)) return null;

  const time = (1 - delta / window) * (knownStart ? 1 : policy.receiptSimilarity);
  const values = { ...compared, time };
  const applicable = (Object.keys(policy.weights) as Criterion[]).filter((key) => key !== "attack" || (a.domain === "CYBER" && b.domain === "CYBER"));
  let total = 0;
  let observed = 0;
  let weighted = 0;
  for (const key of applicable) {
    const weight = policy.weights[key];
    total += weight;
    const similarity = values[key];
    if (similarity == null) continue;
    observed += weight;
    weighted += weight * similarity;
  }
  if (!(observed > 0 && observed / total >= policy.minCoverage)) return null;
  const score = weighted / observed;
  const threshold = a.verification_level === "SUSPECTED" || b.verification_level === "SUSPECTED" ? policy.suspectedThreshold : policy.matchThreshold;
  return { score, coverage: observed / total, qualifies: score >= threshold, compared, knownStart, witnessId: b.id };
}

function review(reason: string): FusionDecision {
  return { incidentId: null, reasons: [`בדיקת שיוך: ${reason}`] };
}

/** Ranks incidents by their best individual report. Evidence from separate witnesses is never combined into one score. */
export function matchReport(report: Report, incidents: readonly FusionIncident[], reports: readonly Report[], policy = fusionPolicy): FusionDecision {
  const candidates = new Set(incidents.filter((i) => i.city_id === report.city_id).map((i) => i.id));
  const peers = reports.filter((p) => p.id !== report.id && p.city_id === report.city_id && !p.is_duplicate && p.incident_id && candidates.has(p.incident_id));
  const byId = new Set<string>();
  const differentEventIds = new Set<string>();
  if (report.related_incident_id && candidates.has(report.related_incident_id)) byId.add(report.related_incident_id);
  for (const peer of peers) {
    if (report.external_event_id && report.fusion_source && peer.external_event_id && peer.fusion_source === report.fusion_source) {
      if (peer.external_event_id === report.external_event_id) byId.add(peer.incident_id!);
      else differentEventIds.add(peer.incident_id!);
    }
  }
  if (byId.size > 1) return review("המזהים מפנים לאירועים שונים");
  const referenced = [...byId][0];
  if (referenced) {
    if (differentEventIds.has(referenced)) return review("מזהי אירוע חיצוניים שונים מאותו מקור");
    const linked = peers.filter((p) => p.incident_id === referenced);
    if (linked.length && linked.every((p) => Object.values(evidence(report, p, policy)).some((value) => value === -1))) {
      return review("מזהה משותף ופרטי דיווח שאינם תואמים");
    }
    return { incidentId: referenced, reasons: ["שיוך לפי מזהה אירוע באותה עיר"] };
  }

  const matches = new Map<string, NonNullable<ReturnType<typeof witnessMatch>>>();
  for (const peer of peers) {
    if (differentEventIds.has(peer.incident_id!)) continue;
    const match = witnessMatch(report, peer, policy);
    if (!match) continue;
    const previous = matches.get(peer.incident_id!);
    if (!previous || compareWitness(match, previous) < 0) {
      matches.set(peer.incident_id!, match);
    }
  }
  const ranked = [...matches].sort(([aId, a], [bId, b]) => b.score - a.score || b.coverage - a.coverage || aId.localeCompare(bId));
  const best = ranked.find(([, match]) => match.qualifies);
  if (!best) return { incidentId: null, reasons: ["לא נמצאה התאמה מספקת לדיווחים קודמים"] };
  const rival = ranked.find(([id]) => id !== best[0]);
  if (rival && best[1].score - rival[1].score < policy.ambiguityMargin) return review("נמצאו כמה אירועים עם התאמה דומה");
  const { score, coverage, compared, knownStart } = best[1];
  return { incidentId: best[0], reasons: [
    `שיוך לפי ראיות: התאמה ${(score * 100).toFixed(1)}%, כיסוי ${(coverage * 100).toFixed(1)}%`,
    ...((compared.location ?? 0) > 0 ? ["מיקום תואם"] : []),
    ...((compared.services ?? 0) > 0 ? ["שירותים משותפים"] : []),
    ...(knownStart ? ["השוואת מועדי התחלה מדווחים"] : ["חלון לפי זמני קליטה"]),
  ] };
}

function compareWitness(a: NonNullable<ReturnType<typeof witnessMatch>>, b: NonNullable<ReturnType<typeof witnessMatch>>) {
  return Number(b.qualifies) - Number(a.qualifies) || b.score - a.score || b.coverage - a.coverage || a.witnessId.localeCompare(b.witnessId);
}

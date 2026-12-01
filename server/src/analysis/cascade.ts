import type {
  CascadeCriterion, DocumentedBackup, Incident, Report, ServiceNode, ServiceStatus, VerifiedServiceImpact,
} from "@ccc/shared";

export type CascadeIncident = Pick<Incident, "id" | "city_id" | "affected_service_keys">;
export type CascadeReport = Pick<Report, "id" | "city_id" | "incident_id" | "is_duplicate" | "affected_asset_keys" | "claims" | "observed_at">;
export type CascadeNode = Pick<ServiceNode, "city_id" | "key" | "depends_on" | "criticality" | "backup_type" | "backup_minutes_remaining">;

/** Server-recorded evidence from an explicit, authorised incident-specific service check. */
export interface VerifiedServiceObservation {
  id: string;
  city_id: string;
  incident_id: string;
  service_key: string;
  observed_service_status: ServiceStatus;
  ts: string;
  created_at: string;
}

export interface CascadeInput {
  incident: CascadeIncident;
  reports: readonly CascadeReport[];
  nodes: readonly CascadeNode[];
  catalogueKeys: readonly string[];
  observations: readonly VerifiedServiceObservation[];
  asOf: Date;
}

function isImpact(status: unknown): status is VerifiedServiceImpact["status"] {
  return status === "DOWN" || status === "DEGRADED";
}

function reportedServices(incident: CascadeIncident, reports: readonly CascadeReport[], asOf: number) {
  const reported = new Map<string, { ids: Set<string>; lastObservedAt: number }>();
  const linked = reports.filter((r) => r.city_id === incident.city_id && r.incident_id === incident.id && !r.is_duplicate);
  for (const r of linked) {
    const keys = new Set(r.affected_asset_keys);
    for (const [claim, value] of Object.entries(r.claims)) {
      const match = /^service\.([a-z0-9_]+)\.(affected|status)$/.exec(claim.trim().toLowerCase());
      if (!match?.[1]) continue;
      if (match[2] === "affected" ? value === true : typeof value === "string" && isImpact(value.trim().toUpperCase())) keys.add(match[1]);
    }
    const observedAt = r.observed_at === null ? NaN : Date.parse(r.observed_at);
    for (const key of keys) {
      let evidence = reported.get(key);
      if (!evidence) {
        evidence = { ids: new Set(), lastObservedAt: -Infinity };
        reported.set(key, evidence);
      }
      evidence.ids.add(r.id);
      if (observedAt <= asOf) evidence.lastObservedAt = Math.max(evidence.lastObservedAt, observedAt);
    }
  }
  // Old incidents can have a reported service list but no surviving linked reports.
  if (!linked.length) for (const key of incident.affected_service_keys) reported.set(key, { ids: new Set(), lastObservedAt: -Infinity });
  return reported;
}

function latestObservations(incident: CascadeIncident, observations: readonly VerifiedServiceObservation[], asOf: number) {
  const latest = new Map<string, { row: VerifiedServiceObservation; observed: number; recorded: number }>();
  for (const row of observations) {
    if (row.city_id !== incident.city_id || row.incident_id !== incident.id) continue;
    const observed = Date.parse(row.ts);
    if (!(observed <= asOf)) continue;
    const recorded = Date.parse(row.created_at);
    const current = latest.get(row.service_key);
    if (!current || observed > current.observed || (observed === current.observed
      && (recorded > current.recorded || (recorded === current.recorded && row.id > current.row.id)))) {
      latest.set(row.service_key, { row, observed, recorded });
    }
  }
  return latest;
}

function backupOf(node: CascadeNode): DocumentedBackup | null {
  if (node.backup_type === null && node.backup_minutes_remaining === null) return null;
  return { serviceKey: node.key, type: node.backup_type, documentedMinutes: node.backup_minutes_remaining, availability: "unknown" };
}

/** Follows prerequisite -> dependent, keeping one shortest path for each service. */
export function assessCascade({ incident, reports, nodes, catalogueKeys, observations, asOf }: CascadeInput): CascadeCriterion {
  const evaluatedAt = asOf.getTime();
  if (!Number.isFinite(evaluatedAt)) throw new RangeError("asOf must be a valid timestamp");
  const cityNodes = new Map(nodes.filter((n) => n.city_id === incident.city_id).map((n) => [n.key, n]));
  const reportEvidence = reportedServices(incident, reports, evaluatedAt);
  const verifiedEvidence = latestObservations(incident, observations, evaluatedAt);
  const verified = new Map<string, VerifiedServiceImpact>();
  const recovered = new Set<string>();
  for (const [key, { row, observed }] of verifiedEvidence) {
    const reported = reportEvidence.get(key);
    if (isImpact(row.observed_service_status)) {
      verified.set(key, { serviceKey: key, reportIds: [...(reported?.ids ?? [])].sort(), status: row.observed_service_status,
        observedAt: new Date(observed).toISOString(), evidenceId: row.id });
    } else if (row.observed_service_status === "OK" && reported && reported.lastObservedAt <= observed) {
      recovered.add(key);
    }
  }

  const dependents = new Map<string, string[]>();
  const missingDependencies: CascadeCriterion["missingDependencies"] = [];
  for (const key of [...cityNodes.keys()].sort()) {
    for (const prerequisite of [...new Set(cityNodes.get(key)!.depends_on)].sort()) {
      if (!cityNodes.has(prerequisite)) {
        missingDependencies.push({ serviceKey: key, dependencyKey: prerequisite });
        continue;
      }
      if (!dependents.has(prerequisite)) dependents.set(prerequisite, []);
      dependents.get(prerequisite)!.push(key);
    }
  }

  const directKeys = [...new Set([...reportEvidence.keys(), ...verified.keys()])].sort();
  const missingCatalogueKeys = [...new Set(catalogueKeys)].filter((key) => !cityNodes.has(key)).sort();
  const unknownSourceKeys = directKeys.filter((key) => !cityNodes.has(key));
  const coverage = !cityNodes.size ? "missing" : missingCatalogueKeys.length || missingDependencies.length || unknownSourceKeys.length ? "partial" : "complete";

  const queue = directKeys.filter((key) => cityNodes.has(key) && !recovered.has(key));
  const sourceCount = queue.length;
  const visits = new Map(queue.map((key) => [key, { previous: null as string | null, distance: 0 }]));
  const possible: CascadeCriterion["possible"] = [];
  for (let index = 0; index < queue.length; index++) {
    const key = queue[index]!;
    const visit = visits.get(key)!;
    if (visit.distance > 0 && !reportEvidence.has(key) && !verified.has(key)) {
      const path: string[] = [];
      for (let item: string | null = key; item !== null; item = visits.get(item)!.previous) path.push(item);
      path.reverse();
      possible.push({ serviceKey: key, distance: visit.distance, path, criticality: cityNodes.get(key)!.criticality,
        backupsOnPath: path.slice(1).map((step) => backupOf(cityNodes.get(step)!)).filter((backup) => backup !== null) });
    }
    for (const next of dependents.get(key) ?? []) {
      if (visits.has(next)) continue;
      visits.set(next, { previous: key, distance: visit.distance + 1 });
      queue.push(next);
    }
  }

  const usable = coverage === "complete" && sourceCount > 0;
  return {
    coverage, missingCatalogueKeys, missingDependencies, unknownSourceKeys, recoveredSourceKeys: [...recovered].sort(),
    reported: directKeys.filter((key) => !verified.has(key)).map((serviceKey) => ({ serviceKey, reportIds: [...reportEvidence.get(serviceKey)!.ids].sort() })),
    verified: directKeys.flatMap((key) => verified.get(key) ?? []), possible,
    possibleServiceCount: usable ? possible.length : null,
    farthestHop: usable ? possible.at(-1)?.distance ?? 0 : null,
  };
}

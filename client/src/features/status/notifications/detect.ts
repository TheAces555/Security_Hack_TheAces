/**
 * Turns live store changes into short banners for the commander (Team A).
 * Pure functions: the caller passes the previous and next rows and decides when to run them.
 *
 * Shown:
 *   - a new incident opened by an external report (agency portal, agency API, simulator)
 *   - a new external report that joins an existing incident
 *   - an external report not linked to any incident yet
 *   - an incident's status changed by someone else
 *   - an incident's risk rising into "high" or "critical"
 *   - a new unresolved contradiction between two reports of the same incident
 * Not shown: the first snapshot, reconnect snapshots, and the user's own changes (they get their own toast).
 */
import { INCIDENT_STATUS_HE, directRiskServiceKeys, type Contradiction, type Incident, type IncidentRiskResult, type Report, type RiskLevel } from "@ccc/shared";
import { newIncidentHeading } from "./critical.ts";

export type BannerTone = "critical" | "warning" | "info" | "good";

export interface Banner {
  id: string;
  tone: BannerTone;
  /** Short line, e.g. "אירוע חדש מגוף חיצוני". */
  heading: string;
  /** The incident or report title. Untrusted external text: render as plain text only. */
  title: string;
  detail?: string;
  incidentId?: string;
}

/** How many banners one burst may show before they are folded into one summary banner. */
export const MAX_BANNERS_PER_BURST = 3;

const LEVEL_RANK = { unknown: -1, low: 0, medium: 1, high: 2, critical: 3 } as const;

export const isExternal = (r: Pick<Report, "source_channel">) => r.source_channel !== "MANUAL";

const toneFor = (band: RiskLevel | null | undefined): BannerTone => band === "critical" ? "critical" : band === "high" ? "warning" : "info";
const formatScore = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 2 });

interface AlertState {
  incidents: Incident[];
  reports: Report[];
  riskByIncident: ReadonlyMap<string, IncidentRiskResult>;
}

export interface Changes {
  /** Incidents that did not exist before. Decided later, once their reports have arrived. */
  newIncidentIds: string[];
  /** External reports that did not exist before. Decided later, once they are linked. */
  newExternalReportIds: string[];
  /** Banners that can be shown right away (status changes, escalations). */
  immediate: Banner[];
}

export function collectChanges(
  prev: AlertState & { contradictions: Contradiction[] },
  next: AlertState & { contradictions: Contradiction[] },
  isOwnChange: (incidentId: string) => boolean,
): Changes {
  const out: Changes = { newIncidentIds: [], newExternalReportIds: [], immediate: [] };

  if (next.contradictions !== prev.contradictions) {
    const before = new Set(prev.contradictions.map((c) => c.id));
    const incidentById = new Map(next.incidents.map((i) => [i.id, i]));
    for (const c of next.contradictions) {
      if (c.resolved || before.has(c.id)) continue;
      const incident = incidentById.get(c.incident_id);
      out.immediate.push({
        id: `contradiction:${c.id}`,
        tone: "warning",
        heading: "זוהתה סתירה בדיווחים",
        title: incident?.title_he ?? "אירוע",
        detail: c.description_he,
        incidentId: c.incident_id,
      });
    }
  }

  if (next.incidents !== prev.incidents) {
    const before = new Map(prev.incidents.map((i) => [i.id, i]));
    for (const i of next.incidents) {
      const p = before.get(i.id);
      if (!p) {
        out.newIncidentIds.push(i.id);
        continue;
      }
      if (p.status !== i.status) {
        if (isOwnChange(i.id)) continue;
        out.immediate.push({
          id: `status:${i.id}:${i.status}:${i.updated_at}`,
          tone: i.status === "RESOLVED" ? "good" : toneFor(next.riskByIncident.get(i.id)?.band),
          heading: i.status === "RESOLVED" ? "אירוע נסגר" : `סטטוס עודכן: ${INCIDENT_STATUS_HE[i.status]}`,
          title: i.title_he,
          detail: `היה: ${INCIDENT_STATUS_HE[p.status]}`,
          incidentId: i.id,
        });
      }
    }
  }

  if (prev.riskByIncident !== next.riskByIncident) {
    for (const i of next.incidents) {
      const previous = prev.riskByIncident.get(i.id);
      const current = next.riskByIncident.get(i.id);
      const was = previous?.band ?? "unknown";
      const now = current?.band ?? "unknown";
      if (i.status === "RESOLVED" || !previous || !current || current.score === null || LEVEL_RANK[now] <= LEVEL_RANK[was] || LEVEL_RANK[now] < LEVEL_RANK.high) continue;
      if (now === "critical" && next.reports.some((r) => r.incident_id === i.id && !r.is_duplicate && !r.seen_by_city && isExternal(r))) continue;
      const score = formatScore.format(current.score);
      const before = previous.score === null ? null : formatScore.format(previous.score);
      out.immediate.push({
        id: `risk:${i.id}:${now}:${current.score}`,
        tone: toneFor(current.band),
        heading: was === "unknown" ? "נקבע ציון סיכון לאירוע" : now === "critical" ? "האירוע הסלים לרמה קריטית" : "רמת הסיכון של האירוע עלתה",
        title: i.title_he,
        detail: before === null ? `ציון סיכון ${score}` : `ציון סיכון ${before} ← ${score}`,
        incidentId: i.id,
      });
    }
  }

  if (next.reports !== prev.reports) {
    const before = new Set(prev.reports.map((r) => r.id));
    for (const r of next.reports) if (!before.has(r.id) && isExternal(r)) out.newExternalReportIds.push(r.id);
  }
  return out;
}

/**
 * Decides the pending items against the store as it is now (a moment later, so the report's
 * incident link has usually arrived). A new incident is announced only when an external report opened it.
 */
export function resolvePending(state: AlertState, newIncidentIds: Iterable<string>, newExternalReportIds: Iterable<string>): Banner[] {
  const incidents = new Map(state.incidents.map((i) => [i.id, i]));
  const reports = new Map(state.reports.map((r) => [r.id, r]));
  const pendingReports = [...newExternalReportIds].map((id) => reports.get(id)).filter((r): r is Report => !!r && !r.is_duplicate);
  const banners: Banner[] = [];
  const announced = new Set<string>();

  for (const id of newIncidentIds) {
    const i = incidents.get(id);
    if (!i) continue;
    const linked = state.reports.filter((r) => r.incident_id === id);
    const openedExternally = linked.some(isExternal) || (linked.length === 0 && pendingReports.some((r) => !r.incident_id));
    if (!openedExternally) continue;
    announced.add(id);
    // Critical incidents are shown by the blocking window (critical.ts), not by a banner.
    const risk = state.riskByIncident.get(id);
    if (i.status !== "RESOLVED" && risk?.band === "critical") continue;
    const affected = directRiskServiceKeys(risk).length;
    banners.push({
      id: `new:${id}`,
      tone: toneFor(risk?.band),
      heading: newIncidentHeading(i),
      title: i.title_he,
      detail: affected ? `${affected} שירותים מושפעים` : undefined,
      incidentId: id,
    });
  }

  for (const r of pendingReports) {
    if (r.incident_id && announced.has(r.incident_id)) continue;
    const i = r.incident_id ? incidents.get(r.incident_id) : undefined;
    if (i) {
      if (announced.has(i.id)) continue;
      announced.add(i.id);
      const band = state.riskByIncident.get(i.id)?.band;
      if (i.status !== "RESOLVED" && band === "critical") continue;
      banners.push({ id: `report:${r.id}`, tone: toneFor(band), heading: "עדכון חדש לאירוע", title: i.title_he, detail: `דיווח מגוף חיצוני: ${r.title_he}`, incidentId: i.id });
    } else {
      banners.push({ id: `report:${r.id}`, tone: r.reported_severity !== null && r.reported_severity >= 4 ? "warning" : "info", heading: "דיווח חדש מגוף חיצוני", title: r.title_he });
    }
  }
  return banners;
}

/** A burst bigger than MAX_BANNERS_PER_BURST becomes one summary banner instead of a wall of cards. */
export function collapseBurst(banners: Banner[]): Banner[] {
  if (banners.length <= MAX_BANNERS_PER_BURST) return banners;
  const worst: BannerTone = banners.some((b) => b.tone === "critical") ? "critical" : banners.some((b) => b.tone === "warning") ? "warning" : "info";
  return [{ id: `burst:${banners.map((b) => b.id).join(",")}`, tone: worst, heading: `${banners.length} עדכונים חדשים`, title: "התקבלו כמה עדכונים בבת אחת", detail: "הפרטים בטבלת האירועים הפעילים" }];
}

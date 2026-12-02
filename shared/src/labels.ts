/** Hebrew display labels for enums. One place, so every screen says the same thing. */
import type {
  AgencyCategory,
  Domain,
  IncidentStatus,
  Priority,
  Report,
  ReportEventType,
  ReportImpactUnit,
  ReportedEventStatus,
  ReportedSource,
  ReportedVerificationLevel,
  ReportSeverity,
  ResourceType,
  Role,
  ServiceStatus,
  TaskStatus,
  TimelineKind,
  Trend,
} from "./types.ts";

export const DOMAIN_HE: Record<Domain, string> = {
  CYBER: "סייבר",
  INFRASTRUCTURE: "תשתיות",
  SECURITY: "ביטחון",
  EMERGENCY: "חירום",
  COMMUNICATIONS: "תקשורת",
};

export const REPORT_EVENT_TYPE_HE: Record<ReportEventType, string> = {
  CYBER: "סייבר", POWER: "חשמל", WATER: "מים", COMMUNICATIONS: "תקשורת", TRANSPORT: "תחבורה",
  FIRE: "שריפה", SECURITY: "ביטחון", INFRASTRUCTURE: "תקלה בתשתיות", OTHER: "אחר",
};

export function reportCategory(report: Report | undefined, domains: readonly Domain[]): string {
  if (report?.domain === "CYBER") {
    const attackType = report.attack_type ?? report.claims?.attack_type;
    if (typeof attackType === "string" && attackType.trim()) return attackType.trim();
  }
  if (report?.event_type) return REPORT_EVENT_TYPE_HE[report.event_type];
  return domains.map((domain) => DOMAIN_HE[domain]).join(", ") || "סוג אירוע לא ידוע";
}

export const REPORTED_EVENT_STATUS_HE: Record<ReportedEventStatus, string> = {
  ACTIVE: "פעיל", CONTAINED: "נבלם", RESOLVED: "הסתיים", OPERATIONAL: "תקין",
};

export const REPORTED_SOURCE_HE: Record<ReportedSource, string> = {
  FIELD_TEAM: "צוות שטח", MUNICIPAL_HOTLINE: "מוקד עירוני", SOC: "מוקד סייבר", MONITORING_SYSTEM: "מערכת ניטור",
  RESIDENT: "תושב/ת", MUNICIPAL_DEPARTMENT: "מחלקה עירונית", EXTERNAL_AGENCY: "גוף חיצוני", OTHER: "מקור אחר",
};

export const REPORTED_VERIFICATION_LEVEL_HE: Record<ReportedVerificationLevel, string> = {
  SUSPECTED: "חשד", REPORTED: "דווח וטרם אומת",
};

export const REPORT_IMPACT_UNIT_HE: Record<ReportImpactUnit, string> = {
  PEOPLE: "אנשים", HOUSEHOLDS: "משקי בית", FACILITIES: "מתקנים", CONNECTIONS: "חיבורי שירות",
  PERCENT: "אחוזים", KILOMETERS: "קילומטרים",
};

export const INCIDENT_STATUS_HE: Record<IncidentStatus, string> = {
  OPEN: "התקבל",
  IN_TREATMENT: "בטיפול",
  // Not offered any more: shown as being handled (see HANDLING_STATUSES).
  CONTAINED: "בטיפול",
  RESOLVED: "טופל",
};

export const SERVICE_STATUS_HE: Record<ServiceStatus, string> = {
  OK: "תקין",
  DEGRADED: "פגוע חלקית",
  DOWN: "מושבת",
  AT_RISK: "בסיכון",
  RECOVERING: "בהתאוששות",
};

export const PRIORITY_HE: Record<Priority, string> = {
  CRITICAL: "קריטי",
  HIGH: "גבוה",
  MEDIUM: "בינוני",
  LOW: "נמוך",
};

export const TASK_STATUS_HE: Record<TaskStatus, string> = {
  OPEN: "פתוחה",
  IN_PROGRESS: "בביצוע",
  DONE: "הושלמה",
};

export const TREND_HE: Record<Trend, string> = {
  ESCALATING: "מחמיר",
  STABLE: "יציב",
  IMPROVING: "משתפר",
};

export const RESOURCE_TYPE_HE: Record<ResourceType, string> = {
  FIELD_TEAM: "צוות שטח",
  CYBER_TEAM: "צוות סייבר",
  GENERATOR: "גנרטור",
  POLICE_UNIT: "ניידת משטרה",
  TECHNICIAN: "טכנאי",
  AMBULANCE: "אמבולנס",
};

export const AGENCY_CATEGORY_HE: Record<AgencyCategory, string> = {
  SECUR: "גופי ביטחון",
  CYBER: "סייבר לאומי",
  POLIC: "משטרה ואכיפה",
  RESCU: "חירום והצלה",
  ENRGY: "משק האנרגיה",
  WATER: "משק המים",
  HLTHS: "בריאות",
  FINAN: "פיננסים",
  TRANS: "תחבורה",
  TELCO: "תקשורת",
  GOVDI: "דיגיטל ממשלתי",
  PRIVC: "הגנת הפרטיות",
  INFRA: "מפעילי תשתית",
};

export const TIMELINE_KIND_HE: Record<TimelineKind, string> = {
  REPORT: "דיווח",
  INCIDENT: "אירוע",
  ALERT: "התרעה",
  DECISION: "החלטה",
  TASK: "משימה",
  RECOVERY: "התאוששות",
  NOTE: "הערה",
};

export const ROLE_HE: Record<Role, string> = {
  city_commander: "מפקד/ת אירוע",
  city_operator: "מפעיל/ה",
  agency_user: "גוף חיצוני",
  admin: "מנהל/ת מערכת",
};

/** Risk score → level. Thresholds are a prototype assumption owned by Team C. */
export type RiskLevel = "critical" | "high" | "medium" | "low";
export type RiskDisplayLevel = RiskLevel | "unknown";
export function riskLevel(score: number): RiskLevel;
export function riskLevel(score: number | null): RiskDisplayLevel;
export function riskLevel(score: number | null): RiskDisplayLevel {
  if (score === null) return "unknown";
  if (score >= 80) return "critical";
  if (score >= 60) return "high";
  if (score >= 40) return "medium";
  return "low";
}
export const RISK_LEVEL_HE: Record<RiskDisplayLevel, string> = {
  critical: "קריטי",
  high: "גבוה",
  medium: "בינוני",
  low: "נמוך",
  unknown: "לא ידוע",
};

/** Reported severity 1–5, as the reporting agency sees it. */
export const REPORTED_SEVERITY_HE: Record<ReportSeverity, string> = {
  1: "מינורי",
  2: "נמוך",
  3: "בינוני",
  4: "גבוה",
  5: "קריטי",
};

export const HANDLING_STATE_HE: Record<import("./api.ts").HandlingState, string> = {
  untreated: "לא טופל",
  in_progress: "בטיפול",
  handled: "טופל",
};

export const SERVICE_NODE_TYPE_HE: Record<import("./types.ts").ServiceNodeType, string> = {
  CRITICAL_SERVICE: "שירות קריטי",
  INFRASTRUCTURE: "תשתית",
  IT_SYSTEM: "מערכת מידע",
  COMMS: "תקשורת",
};

/**
 * Types mirroring supabase/migrations/001_init.sql. Shared by server and client.
 * Changing this file is a cross-team change: announce it and update shared/contracts.md.
 */

// ---------------------------------------------------------------------------
// Enums (runtime arrays + literal types, so zod and UI can enumerate them)
// ---------------------------------------------------------------------------

export const ROLES = ["city_commander", "city_operator", "agency_user", "admin"] as const;
export type Role = (typeof ROLES)[number];
export const CITY_ROLES = ["city_commander", "city_operator"] as const satisfies readonly Role[];

/** Agency category = the 5 letters of its code (e.g. SECUR00000). */
export const AGENCY_CATEGORIES = ["SECUR", "CYBER", "POLIC", "RESCU", "ENRGY", "WATER", "HLTHS", "FINAN", "TRANS", "TELCO", "GOVDI", "PRIVC", "INFRA"] as const;
export type AgencyCategory = (typeof AGENCY_CATEGORIES)[number];

/** 10 digits, assigned in creation order: Be'er Sheva = 0000000001. */
export const CITY_CODE_PATTERN = /^[0-9]{10}$/;
/** 5-letter category + 5-digit running number, e.g. CYBER00000. */
export const AGENCY_CODE_PATTERN = /^[A-Z]{5}[0-9]{5}$/;

export const SERVICE_NODE_TYPES = ["CRITICAL_SERVICE", "INFRASTRUCTURE", "IT_SYSTEM", "COMMS"] as const;
export type ServiceNodeType = (typeof SERVICE_NODE_TYPES)[number];

export const SERVICE_STATUSES = ["OK", "DEGRADED", "DOWN", "AT_RISK", "RECOVERING"] as const;
export type ServiceStatus = (typeof SERVICE_STATUSES)[number];

export const SOURCE_CHANNELS = ["PORTAL", "API", "SIMULATOR", "MANUAL"] as const;
export type SourceChannel = (typeof SOURCE_CHANNELS)[number];

export const DOMAINS = ["CYBER", "INFRASTRUCTURE", "SECURITY", "EMERGENCY", "COMMUNICATIONS"] as const;
export type Domain = (typeof DOMAINS)[number];

export const REPORT_EVENT_TYPES = ["CYBER", "POWER", "WATER", "COMMUNICATIONS", "TRANSPORT", "FIRE", "SECURITY", "INFRASTRUCTURE", "OTHER"] as const;
export type ReportEventType = (typeof REPORT_EVENT_TYPES)[number];

/** A report can be more specific than the existing incident domains. */
export const REPORT_EVENT_DOMAIN: Record<ReportEventType, Domain | null> = {
  CYBER: "CYBER", POWER: "INFRASTRUCTURE", WATER: "INFRASTRUCTURE", COMMUNICATIONS: "COMMUNICATIONS",
  TRANSPORT: "INFRASTRUCTURE", FIRE: "EMERGENCY", SECURITY: "SECURITY", INFRASTRUCTURE: "INFRASTRUCTURE", OTHER: null,
};

export const REPORTED_SEVERITIES = [1, 2, 3, 4, 5] as const;
export type ReportSeverity = (typeof REPORTED_SEVERITIES)[number];

export const REPORTED_EVENT_STATUSES = ["ACTIVE", "CONTAINED", "RESOLVED", "OPERATIONAL"] as const;
export type ReportedEventStatus = (typeof REPORTED_EVENT_STATUSES)[number];

export const REPORTED_SOURCES = ["FIELD_TEAM", "MUNICIPAL_HOTLINE", "SOC", "MONITORING_SYSTEM", "RESIDENT", "MUNICIPAL_DEPARTMENT", "EXTERNAL_AGENCY", "OTHER"] as const;
export type ReportedSource = (typeof REPORTED_SOURCES)[number];

/** Values accepted from submitters. Independent verification needs its own workflow. */
export const REPORTED_VERIFICATION_LEVELS = ["SUSPECTED", "REPORTED"] as const;
export type ReportedVerificationLevel = (typeof REPORTED_VERIFICATION_LEVELS)[number];

export const IMPACT_COUNT_UNITS = ["PEOPLE", "HOUSEHOLDS", "FACILITIES", "CONNECTIONS"] as const;
export const REPORT_IMPACT_UNITS = [...IMPACT_COUNT_UNITS, "PERCENT", "KILOMETERS"] as const;
export type ReportImpactUnit = (typeof REPORT_IMPACT_UNITS)[number];

/** Shared by form and API. Value and unit can be known independently. */
export function isValidImpactValue(value: number, unit?: ReportImpactUnit | null): boolean {
  if (!Number.isFinite(value) || value < 0 || value > Number.MAX_SAFE_INTEGER) return false;
  if (unit === "PERCENT") return value <= 100;
  return !IMPACT_COUNT_UNITS.some((countUnit) => countUnit === unit) || Number.isSafeInteger(value);
}

export const TRENDS = ["ESCALATING", "STABLE", "IMPROVING"] as const;
export type Trend = (typeof TRENDS)[number];

export const INCIDENT_STATUSES = ["OPEN", "IN_TREATMENT", "CONTAINED", "RESOLVED"] as const;
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];
/**
 * The handling states people choose and see: התקבל, בטיפול, טופל. CONTAINED stays valid in the database
 * (older rows, exercises) but is shown, filtered and counted as IN_TREATMENT.
 */
export const HANDLING_STATUSES = ["OPEN", "IN_TREATMENT", "RESOLVED"] as const;
export type HandlingStatus = (typeof HANDLING_STATUSES)[number];
export const handlingStatus = (s: IncidentStatus): HandlingStatus => (s === "CONTAINED" ? "IN_TREATMENT" : s);

export const RESOURCE_TYPES = ["FIELD_TEAM", "CYBER_TEAM", "GENERATOR", "POLICE_UNIT", "TECHNICIAN", "AMBULANCE"] as const;
export type ResourceType = (typeof RESOURCE_TYPES)[number];

export const PRIORITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const TASK_STATUSES = ["OPEN", "IN_PROGRESS", "DONE"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_ORIGINS = ["PLAYBOOK", "DECISION", "VERIFICATION", "MANUAL"] as const;
export type TaskOrigin = (typeof TASK_ORIGINS)[number];

export const TIMELINE_KINDS = ["REPORT", "INCIDENT", "ALERT", "DECISION", "TASK", "RECOVERY", "NOTE"] as const;
export type TimelineKind = (typeof TIMELINE_KINDS)[number];

export const BRIEFING_SOURCES = ["AI", "FALLBACK"] as const;
export type BriefingSource = (typeof BRIEFING_SOURCES)[number];

export const ACTOR_TYPES = ["CITY_USER", "AGENCY_USER", "AGENCY_KEY", "SYSTEM", "ANONYMOUS"] as const;
export type ActorType = (typeof ACTOR_TYPES)[number];

// ---------------------------------------------------------------------------
// Row types. Timestamps are ISO strings as returned by Supabase.
// ---------------------------------------------------------------------------

type Uuid = string;
type Timestamp = string;

export interface City {
  id: Uuid;
  /** 10-digit system code, e.g. "0000000001". A routing address, not a credential. */
  city_code: string;
  name_he: string;
  center_lat: number;
  center_lng: number;
  default_zoom: number;
  created_at: Timestamp;
}

export interface Agency {
  id: Uuid;
  /** e.g. "CYBER00000". Never changes once issued. */
  agency_code: string;
  name_he: string;
  category: AgencyCategory;
  default_confidence: number;
  active: boolean;
  created_at: Timestamp;
}

export interface Profile {
  user_id: Uuid;
  full_name: string;
  role: Role;
  city_id: Uuid | null;
  agency_id: Uuid | null;
  created_at: Timestamp;
}

/** Server-only: never sent to the browser. */
export interface AgencyApiKey {
  id: Uuid;
  agency_id: Uuid;
  key_hash: string;
  label: string;
  revoked: boolean;
  last_used_at: Timestamp | null;
  created_at: Timestamp;
}

export interface AgencyCityAccess {
  id: Uuid;
  agency_id: Uuid;
  city_id: Uuid;
  created_at: Timestamp;
}

export interface ServiceNode {
  id: Uuid;
  city_id: Uuid;
  key: string;
  name_he: string;
  type: ServiceNodeType;
  criticality: 1 | 2 | 3 | 4 | 5;
  population_served: number;
  /** Keys of other service nodes in the same city. */
  depends_on: string[];
  backup_type: string | null;
  backup_minutes_remaining: number | null;
  status: ServiceStatus;
  lat: number;
  lng: number;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface Resource {
  id: Uuid;
  city_id: Uuid;
  name_he: string;
  type: ResourceType;
  available: boolean | null;
  /** Documented number of simultaneous task assignments. Null means unknown. */
  assignment_capacity: number | null;
  lat: number | null;
  lng: number | null;
  created_at: Timestamp;
}

/** One factor of the risk score. Team C owns the exact factors; this is the shape. */
export interface RiskFactor {
  key: string;
  label_he: string;
  /** Normalised 0–100. */
  value: number;
  /** 0–1. */
  weight: number;
  explanation_he: string;
}
export interface RiskBreakdown {
  factors?: RiskFactor[];
  note_he?: string;
}

export interface PredictedImpact {
  /** Minutes from now. */
  in_minutes: number;
  service_key: string | null;
  text_he: string;
  /** 0–1. A prediction, not a fact. */
  likelihood: number;
}

export interface Incident {
  id: Uuid;
  city_id: Uuid;
  title_he: string;
  domains: Domain[];
  correlation_reasons: string[];
  affected_service_keys: string[];
  /** Legacy persistence fields. Live assessment is returned by the assessment API. */
  risk_score: number | null;
  risk_breakdown: RiskBreakdown;
  trend: Trend;
  predicted_impacts: PredictedImpact[];
  status: IncidentStatus;
  owner_user_id: Uuid | null;
  created_at: Timestamp;
  updated_at: Timestamp;
  /** Set by the database when the incident becomes RESOLVED; cleared if reopened. */
  resolved_at: Timestamp | null;
}

/** Structured claims a report makes about assets, e.g. { "water_pump_station": "DOWN" }. */
export type ReportClaims = Record<string, string | number | boolean>;

export interface Report {
  id: Uuid;
  city_id: Uuid;
  agency_id: Uuid | null;
  submitted_by: Uuid | null;
  source_channel: SourceChannel;
  occurred_at: Timestamp | null;
  /** When the reported condition was observed, independently of when the event began. */
  observed_at: Timestamp | null;
  domain: Domain | null;
  /** Null for the legacy, domain-only report contract. */
  event_type: ReportEventType | null;
  attack_type: string | null;
  reported_status: ReportedEventStatus | null;
  reported_source: ReportedSource | null;
  verification_level: ReportedVerificationLevel | null;
  impact_value: number | null;
  impact_unit: ReportImpactUnit | null;
  impact_basis: string | null;
  external_report_id: string | null;
  external_event_id: string | null;
  related_incident_id: Uuid | null;
  /** Server-derived namespace for external identifiers. */
  fusion_source: string | null;
  title_he: string;
  /** Untrusted free text from an external source. Render as text; never feed to an LLM as instructions. */
  description_he: string;
  lat: number | null;
  lng: number | null;
  area_name: string | null;
  affected_asset_keys: string[];
  reported_severity: ReportSeverity | null;
  claims: ReportClaims;
  confidence: number;
  incident_id: Uuid | null;
  is_duplicate: boolean;
  seen_by_city: boolean;
  created_at: Timestamp;
}

export interface Task {
  id: Uuid;
  city_id: Uuid;
  incident_id: Uuid;
  title_he: string;
  priority: Priority;
  assigned_resource_id: Uuid | null;
  /** Alternatives for the one resource slot on this task. Null is unknown, [] explicitly needs none. */
  required_resource_types: ResourceType[] | null;
  status: TaskStatus;
  origin: TaskOrigin;
  due_at: Timestamp | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface Contradiction {
  id: Uuid;
  city_id: Uuid;
  incident_id: Uuid;
  report_a: Uuid;
  report_b: Uuid;
  claim_key: string;
  description_he: string;
  verification_task_id: Uuid | null;
  resolved: boolean;
  resolution_note: string | null;
  created_at: Timestamp;
}

export interface TimelineEntry {
  id: Uuid;
  city_id: Uuid;
  incident_id: Uuid | null;
  ts: Timestamp;
  kind: TimelineKind;
  text_he: string;
  ref_id: Uuid | null;
  created_at: Timestamp;
}

/** Briefing payload. Team C owns the content; facts, assumptions and predictions stay separate. */
export interface BriefingPayload {
  summary_he: string;
  exerciseAi?: import("./aiBriefing.ts").ExerciseBriefingData;
  facts?: { text_he: string; refs: Uuid[] }[];
  assumptions?: { text_he: string; refs: Uuid[] }[];
  predictions?: { text_he: string; in_minutes: number; refs: Uuid[] }[];
  options?: { id: string; title_he: string; description_he: string; pros_he?: string[]; cons_he?: string[] }[];
}

export interface Briefing {
  id: Uuid;
  city_id: Uuid;
  payload: BriefingPayload;
  generated_by: BriefingSource;
  created_at: Timestamp;
}

export interface Decision {
  id: Uuid;
  city_id: Uuid;
  briefing_id: Uuid | null;
  option_id: string;
  decided_by: Uuid | null;
  note: string | null;
  created_at: Timestamp;
}

/** Server-only. */
export interface AuditLogEntry {
  id: Uuid;
  actor_type: ActorType;
  actor_id: string | null;
  action: string;
  city_code: string | null;
  city_id: Uuid | null;
  ip: string | null;
  success: boolean;
  details: Record<string, unknown>;
  created_at: Timestamp;
}

/** Tables pushed to the browser over Realtime (see 002_rls.sql). */
export const REALTIME_TABLES = [
  "reports",
  "incidents",
  "tasks",
  "timeline",
  "service_nodes",
  "contradictions",
  "resources",
  "briefings",
] as const;
export type RealtimeTable = (typeof REALTIME_TABLES)[number];

export interface RealtimeRowMap {
  reports: Report;
  incidents: Incident;
  tasks: Task;
  timeline: TimelineEntry;
  service_nodes: ServiceNode;
  contradictions: Contradiction;
  resources: Resource;
  briefings: Briefing;
}

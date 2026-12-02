/** Request/response shapes for foundation routes. Team routes add their own shapes here. */
import type {
  City, Domain, Profile, ReportClaims, ReportedEventStatus, ReportedSource, ReportedVerificationLevel,
  ReportEventType, ReportImpactUnit, ReportSeverity, Role,
} from "./types.ts";

/** GET /api/me */
export interface MeResponse {
  profile: Pick<Profile, "user_id" | "full_name" | "role" | "city_id" | "agency_id">;
  email: string | null;
  city: City | null;
  agency: { id: string; name_he: string; agency_code: string } | null;
  clock: ClockState | null;
}

/** Simulated clock of a city. Real time unless the simulator moves it. */
export interface ClockState {
  /** ISO time of the city's clock now. */
  now: string;
  /** 1 = real time. */
  speed: number;
  simulated: boolean;
}

/** Every error response from the server. */
export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}

/** Landing route after login, per role. */
export const HOME_ROUTE: Record<Role, string> = {
  city_commander: "/status",
  city_operator: "/status",
  agency_user: "/agency",
  admin: "/admin/situation",
};

// ---------------------------------------------------------------------------
// Admin API (/api/admin/*), system admin only
// ---------------------------------------------------------------------------

export interface AdminCity {
  id: string;
  city_code: string;
  name_he: string;
  center_lat: number;
  center_lng: number;
  default_zoom: number;
  created_at: string;
  user_count: number;
  agency_count: number;
}

export interface AdminAgency {
  id: string;
  agency_code: string;
  name_he: string;
  category: import("./types.ts").AgencyCategory;
  default_confidence: number;
  active: boolean;
  created_at: string;
  /** City ids this agency may report to. */
  city_ids: string[];
  user_count: number;
  active_key_count: number;
}

export interface AdminUser {
  user_id: string;
  email: string | null;
  full_name: string;
  role: Role;
  city_id: string | null;
  agency_id: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  banned: boolean;
}

export interface AdminApiKey {
  id: string;
  agency_id: string;
  label: string;
  revoked: boolean;
  last_used_at: string | null;
  created_at: string;
}

export interface AdminOverview {
  cities: AdminCity[];
  agencies: AdminAgency[];
  users: AdminUser[];
  keys: AdminApiKey[];
}

/** Returned once when a user is created: the temporary password is never shown again. */
export interface CreatedUserResponse {
  user: AdminUser;
  temporaryPassword: string;
}

/** Returned once when a key is issued: the plaintext key is never shown again. */
export interface IssuedKeyResponse {
  key: AdminApiKey;
  plaintext: string;
}

// ---------------------------------------------------------------------------
// Agency reporting (Team A routes)
// ---------------------------------------------------------------------------

/** GET /api/v1/cities: a city the calling agency may report to. */
export interface AgencyCityOption {
  cityCode: string;
  nameHe: string;
  center: { lat: number; lng: number; zoom: number };
  services: { key: string; nameHe: string; type: import("./types.ts").ServiceNodeType }[];
}

interface ReportSubmissionFields {
  titleHe: string;
  externalReportId?: string;
  externalEventId?: string;
  relatedIncidentId?: string;
  observedAt?: string | null;
  descriptionHe?: string;
  lat?: number;
  lng?: number;
  affectedAssetKeys?: string[];
  claims?: ReportClaims;
}

export interface LegacyReportSubmission extends ReportSubmissionFields {
  domain: Domain;
  areaName?: string;
  occurredAt: string;
  reportedSeverity: ReportSeverity;
}

export interface StructuredReportSubmission extends ReportSubmissionFields {
  eventType: ReportEventType;
  domain?: Domain | null;
  areaName?: string | null;
  attackType?: string | null;
  occurredAt?: string | null;
  reportedSeverity?: ReportSeverity | null;
  reportedStatus?: ReportedEventStatus | null;
  reportedSource?: ReportedSource | null;
  verificationLevel?: ReportedVerificationLevel | null;
  impact?: { value?: number | null; unit?: ReportImpactUnit | null; basis?: string | null } | null;
}

export type ReportSubmission = StructuredReportSubmission | LegacyReportSubmission;

/** The manual route takes the same report shape directly. */
export interface AgencyReportSubmission {
  cityCode: string;
  report: ReportSubmission;
}

export interface ReportReceipt {
  reportId: string;
  isDuplicate: boolean;
}

// ---------------------------------------------------------------------------
// Incident handling (/api/incidents/*, /api/resources/suggest), Team B
// ---------------------------------------------------------------------------

/** GET /api/incidents/:id/details: what the browser cannot read under RLS (other users' names). */
export interface IncidentDetailsResponse {
  owner: { userId: string; fullName: string } | null;
  /** City users who may own an incident. */
  cityUsers: { userId: string; fullName: string; role: "city_commander" | "city_operator" }[];
}

/** GET /api/resources/suggest?taskId=: available resources, best fit first. */
export interface ResourceSuggestion {
  resourceId: string;
  nameHe: string;
  type: import("./types.ts").ResourceType;
  /** Legacy suggestion rank indicator. The city plan supplies at most one proposal for a task. */
  score: number;
  reasonHe: string;
}

// ---------------------------------------------------------------------------
// Agency portal: the agency's own events
// ---------------------------------------------------------------------------

/** How far back the agency board looks, by the time the report was received. */
export const AGENCY_BOARD_HOURS = 24;

export interface AgencyBoardItem {
  /** Incident id, or the report id while no incident is linked. */
  id: string;
  titleHe: string;
  cityCode: string;
  cityNameHe: string;
  reportedSeverity: ReportSeverity | null;
  reportedAt: string;
  state: HandlingState;
  resolvedAt: string | null;
  /** The city opened the report, or already started handling the incident. */
  seenByCity: boolean;
}

/** GET /api/v1/agency/board. Holds only what the agency reported, plus its handling state. */
export interface AgencyBoard {
  generated_at: string;
  /** Reported within the window, newest first. */
  items: AgencyBoardItem[];
  /** Reported before the window and still not handled. */
  olderOpen: AgencyBoardItem[];
}

// ---------------------------------------------------------------------------
// Admin: system-wide situation (read only)
// ---------------------------------------------------------------------------

/** Window for the "busy right now" highlight on the admin map. */
export const RECENT_WINDOW_HOURS = 3;

/** Window for the agencies table on the admin situation screen. */
export const AGENCY_WINDOW_MINUTES = 60;

/** Length of the two city rankings on the admin situation screen. */
export const CITY_RANKING_SIZE = 5;

/** How an incident is shown to the admin. OPEN → untreated; IN_TREATMENT/CONTAINED → in progress. */
export const HANDLING_STATES = ["untreated", "in_progress", "handled"] as const;
export type HandlingState = (typeof HANDLING_STATES)[number];

export type HandlingCounts = Record<HandlingState, number>;

export interface SituationCity {
  id: string;
  city_code: string;
  name_he: string;
  center_lat: number;
  center_lng: number;
  /** All incidents of the city, any status. */
  incident_count: number;
  /** All incidents by handling state. */
  handling: HandlingCounts;
  /** Resolved incidents the average handling time is based on. */
  handled_count: number;
  /** Mean of (resolved_at − created_at) in milliseconds; null when nothing was resolved. */
  avg_handling_ms: number | null;
  /** Incidents opened in the last RECENT_WINDOW_HOURS (any status). */
  recent_count: number;
  /** Highlighted on the map: has recent incidents, and is the busiest or above the average city. */
  hotspot: boolean;
}

/** All figures cover the last AGENCY_WINDOW_MINUTES, across all cities. */
export interface SituationAgency {
  id: string;
  agency_code: string;
  name_he: string;
  category: import("./types.ts").AgencyCategory;
  active: boolean;
  /** Distinct incidents the agency reported during the window. */
  reported_count: number;
  /** Distinct incidents with a report from this agency (from any time) that were resolved during the window. */
  handled_count: number;
  /** Mean handling time of the incidents in handled_count; null when there are none. */
  avg_handling_ms: number | null;
}

/** GET /api/admin/situation */
export interface AdminSituation {
  generated_at: string;
  totals: {
    cities: number;
    active_agencies: number;
    open_incidents: number;
    critical_open: number;
    untreated: number;
  };
  /** Most incidents first. */
  cities: SituationCity[];
  /** City ids for the two rankings, each up to CITY_RANKING_SIZE. */
  most_incidents: string[];
  fewest_incidents: string[];
  /** Most reports in the window first. */
  agencies: SituationAgency[];
}

/** GET /api/admin/incidents?cityId=&agencyId= (no report descriptions: titles only). */
export interface AdminIncidentRow {
  id: string;
  city_id: string;
  city_name_he: string;
  title_he: string;
  /** The current MCDM score, using the existing API field name. */
  risk_score: number | null;
  risk_band: import("./labels.ts").RiskLevel | null;
  status: import("./types.ts").IncidentStatus;
  created_at: string;
}

/** GET /api/admin/cities/:id/contents: what a full city deletion would remove. */
export interface AdminCityContents {
  city_code: string;
  name_he: string;
  /** Accounts that will be deleted (city commanders and operators). */
  users: { full_name: string; email: string | null }[];
  reports: number;
  incidents: number;
  tasks: number;
  services: number;
  resources: number;
}

// ---------------------------------------------------------------------------
// Admin: the system-wide service catalogue
// ---------------------------------------------------------------------------

/** One row of service_catalog. The same services exist in every city; status is per city. */
export interface CatalogService {
  id: string;
  key: string;
  name_he: string;
  type: import("./types.ts").ServiceNodeType;
  criticality: 1 | 2 | 3 | 4 | 5;
  /** Keys of other catalogue services. */
  depends_on: string[];
  backup_type: string | null;
  backup_minutes: number | null;
}

/** GET /api/admin/services */
export interface AdminServices {
  services: (CatalogService & { open_incidents: number })[];
  city_count: number;
}

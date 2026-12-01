// Feature-local types for the "תמונת מצב" (Event status) screen.
// City and department codes are ALWAYS 6-digit strings (leading zeros kept). Never parse them as numbers.

export type Severity = 'critical' | 'high' | 'medium' | 'low';
export type EventStatus = 'received' | 'in_progress' | 'monitoring' | 'resolved';
export type EmergencyLevel = 1 | 2 | 3 | 4;

export interface CrisisEvent {
  id: string; // "INC-2847"
  cityCode: string; // 6 digits
  title: string;
  category: string; // attack type in the commander's language: כופר, מניעת שירות, פישינג, ...
  severity: Severity;
  emergencyLevel?: EmergencyLevel; // drives the "דרגה 4" badge
  status: EventStatus;
  deptCode: string | null; // handling department, 6 digits; null = "טרם הוקצה"
  teamName?: string; // "SOC עירוני – משמרת א׳"
  location: string;
  /** City services this incident hurts, in plain words (Challenge 3: service impact, not IPs or malware). */
  affectedServices?: string[];
  description?: string;
  updatedAt: string; // ISO
  linkedReportIds: string[];
}

export interface IncomingReport {
  id: string;
  cityCode: string;
  sourceDeptCode: string; // who sent it
  sourceLabel: string; // "מוקד 102 / צוות שטח 7"
  text: string;
  severity: Severity;
  receivedAt: string; // ISO
  linkedEventId?: string;
}

export interface NewEventInput {
  cityCode: string;
  title: string;
  category: string;
  severity: Severity;
  status: EventStatus;
  location: string;
  description?: string;
  deptCode: string | null;
  teamName?: string;
  affectedServices?: string[];
  /** UI-only: names of chosen attachments. Nothing is uploaded. */
  attachmentNames?: string[];
}

export interface City {
  code: string;
  name: string;
}

export interface Department {
  code: string;
  name: string;
  shortName: string;
}

/** Static, per-city panels (stat cards, AI insights, summary offsets). Mock today, API later. */
export interface StatusOverview {
  cityCode: string;
  /**
   * Events of this shift that are no longer in the active list (archived / older).
   * Added to the live counts so the summary cards match the shift totals.
   */
  historicalTotal: number;
  historicalCounts: { critical: number; inProgress: number; received: number; resolved: number };
  opsRoomActiveCount: number;
  systemUptimePercent: number;
  responseTimes: Array<{ id: string; label: string; time: string; trend: 'down' | 'up' | 'flat'; changePercent: number }>;
  sectorLoad: Array<{ id: string; label: string; percent: number }>;
  teamReadiness: {
    readinessPercent: number;
    rows: Array<{ id: string; label: string; count: number; tone: 'sage' | 'sky' | 'brown' }>;
  };
  aiInsights: {
    updatedAt: string; // ISO
    riskAssessment: { text: string; percent: number };
    relatedEvents: string;
    recommendedPriority: string;
  };
}

export type StatusChange =
  | { type: 'event_upserted'; event: CrisisEvent }
  | { type: 'report_upserted'; report: IncomingReport };

// Feature-local types for the "תמונת מצב" (Event status) screen.
// Mapped from the shared city store by data/live.ts. City codes are 10-digit strings: never parse them as numbers.

export type Severity = 'critical' | 'high' | 'medium' | 'low';
export type EventStatus = 'received' | 'in_progress' | 'monitoring' | 'resolved';
export type EmergencyLevel = 1 | 2 | 3 | 4;

export interface CrisisEvent {
  id: string; // uuid
  /** Short display reference derived from the id. */
  ref: string;
  cityCode: string;
  title: string;
  category: string; // attack type in the commander's language: כופר, מניעת שירות, פישינג, ...
  severity: Severity;
  emergencyLevel?: EmergencyLevel; // drives the "דרגה 4" badge
  status: EventStatus;
  deptCode: string | null; // not in the shared model yet; always null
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
  ref: string;
  cityCode: string;
  sourceDeptCode: string; // who sent it
  sourceLabel: string; // "מוקד 102 / צוות שטח 7"
  text: string;
  severity: Severity;
  receivedAt: string; // ISO
  linkedEventId?: string;
  /** The city has already seen this report (reports.seen_by_city). */
  seen?: boolean;
}

export interface NewEventInput {
  cityCode: string;
  title: string;
  category: string;
  severity: Severity;
  location: string;
  /** When the attack happened, as an <input type="datetime-local"> value ("2026-12-01T10:20", local time). */
  occurredAt: string;
  description?: string;
  /** Service node keys. */
  affectedServices?: string[];
}



/** Per-city panels (stat cards, AI insights), derived from the city store. */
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
  /** From the latest briefing (Team C). null until one exists. */
  aiInsights: {
    updatedAt: string; // ISO
    riskAssessment: { text: string; percent: number } | null;
    relatedEvents: string;
    recommendedPriority: string | null;
  } | null;
}


import type { ReportEventType, ReportImpactUnit, ReportedEventStatus, ReportedSource, ReportedVerificationLevel, ReportSeverity, RiskDisplayLevel } from '@ccc/shared';

// Feature-local types for the "תמונת מצב" (Event status) screen.
// Mapped from the shared city store by data/live.ts. City codes are 10-digit strings: never parse them as numbers.

export type Severity = RiskDisplayLevel;
export type EventStatus = 'received' | 'in_progress' | 'monitoring' | 'resolved';
export type EmergencyLevel = 1 | 2 | 3 | 4;

export interface CrisisEvent {
  id: string; // uuid
  /** Short display reference derived from the id. */
  ref: string;
  cityCode: string;
  title: string;
  category: string;
  severity: Severity;
  emergencyLevel?: EmergencyLevel; // drives the "דרגה 4" badge
  status: EventStatus;
  deptCode: string | null; // not in the shared model yet; always null
  teamName?: string; // "SOC עירוני – משמרת א׳"
  location: string;
  /** City services this incident hurts, in plain words (Challenge 3: service impact, not IPs or malware). */
  affectedServices?: string[];
  description?: string;
  createdAt: string; // ISO: when the incident was received
  resolvedAt: string | null; // ISO
  updatedAt: string; // ISO
  linkedReportIds: string[];
  /** External reports of this incident that nobody in the city has opened yet. */
  hasUnseen: boolean;
  unseenReportIds: string[];
  /** This incident has an unresolved contradiction between two of its reports. */
  hasOpenContradiction: boolean;
}

export interface NewEventInput {
  cityCode: string;
  title: string;
  eventType: ReportEventType | '';
  attackType: string;
  severity: ReportSeverity | null;
  location: string;
  /** Event start as a datetime-local value in the device's timezone, or empty when unknown. */
  occurredAt: string;
  observedAt?: string;
  reportedStatus: ReportedEventStatus | '';
  reportedSource: ReportedSource | '';
  verificationLevel: ReportedVerificationLevel | '';
  impactValue: string;
  impactUnit: ReportImpactUnit | '';
  impactBasis?: string;
  /** Stable while retrying the same submission from the open form. */
  externalReportId?: string;
  description?: string;
  /** Service node keys. */
  affectedServices?: string[];
  /** Exact point picked on the map; optional. The text `location` stays as the area name. */
  pin?: { lat: number; lng: number } | null;
}



/** Per-city panels (stat cards, AI insights), derived from the city store. */
export interface StatusOverview {
  cityCode: string;
  opsRoomActiveCount: number;
  systemUptimePercent: number;
  /** Today's average handling time; null until an incident received today is resolved. */
  responseTime: { averageMs: number; count: number } | null;
  /** Share of the open incidents' damage per service; percents sum to 100. count = open incidents hitting it. */
  sectorLoad: Array<{ id: string; label: string; count: number; percent: number }>;
  /** From the latest briefing (Team C). null until one exists. */
  aiInsights: {
    updatedAt: string; // ISO
    riskAssessment: { text: string; percent: number } | null;
    relatedEvents: string;
    recommendedPriority: string | null;
  } | null;
}


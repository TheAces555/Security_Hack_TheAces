import {
  Activity,
  CircleCheck,
  CircleExclamationPoint,
  Eye,
  Inbox,
  Info,
  OctagonExclamationPoint,
  TriangleExclamationPoint,
  type LucideIcon,
} from 'lucide-react';
import type { EventStatus, Severity } from './types';

interface SeverityMeta {
  label: string;
  icon: LucideIcon;
  /** Tag classes: soft background + dark ink + border. Text contrast ≥ 4.5:1. */
  tag: string;
  /** Text colour for the minimal (icon + label) form. AA on white. */
  ink: string;
  /** Solid color used for the row bar / timeline dot. */
  bar: string;
  rank: number;
}

export const SEVERITY_META: Record<Severity, SeverityMeta> = {
  critical: {
    label: 'קריטי',
    icon: OctagonExclamationPoint,
    tag: 'bg-ember-soft text-ember-ink border-ember/40',
    ink: 'text-ember-ink',
    bar: 'bg-ember',
    rank: 0,
  },
  high: {
    label: 'גבוה',
    icon: TriangleExclamationPoint,
    tag: 'bg-amber-soft text-amber-ink border-flame/40',
    ink: 'text-amber-ink',
    bar: 'bg-flame',
    rank: 1,
  },
  medium: {
    label: 'בינוני',
    icon: CircleExclamationPoint,
    tag: 'bg-brown-soft text-brown-ink border-brown/40',
    ink: 'text-brown-ink',
    bar: 'bg-brown',
    rank: 2,
  },
  low: {
    label: 'נמוך',
    icon: Info,
    tag: 'bg-sky-soft text-sky-ink border-sky',
    ink: 'text-sky-ink',
    bar: 'bg-sky',
    rank: 3,
  },
};

export const SEVERITIES: Severity[] = ['critical', 'high', 'medium', 'low'];

interface StatusMeta {
  label: string;
  icon: LucideIcon;
  tone: string;
  dot: string;
}

export const STATUS_META: Record<EventStatus, StatusMeta> = {
  received: { label: 'התקבל', icon: Inbox, tone: 'text-sky-ink', dot: 'bg-sky' },
  in_progress: { label: 'בטיפול', icon: Activity, tone: 'text-sage-ink', dot: 'bg-sage' },
  monitoring: { label: 'בבקרה', icon: Eye, tone: 'text-brown-ink', dot: 'bg-brown' },
  resolved: { label: 'טופל', icon: CircleCheck, tone: 'text-forest', dot: 'bg-forest' },
};

export const STATUSES: EventStatus[] = ['received', 'in_progress', 'monitoring', 'resolved'];

/** Attack types in the commander's language: what happened, never raw IPs or malware names. */
export const CATEGORIES = [
  'כופר',
  'מניעת שירות (DoS)',
  'השבתת מערכות IoT',
  'חדירה למערכות שליטה',
  'דליפת מידע',
  'פישינג',
  'השתלטות על חשבון',
  'דיסאינפורמציה / Deepfake',
  'מניפולציה במערכות AI',
] as const;

export const UNASSIGNED_LABEL = 'טרם הוקצה';

/** The one card surface used across the screen: hairline border, no resting shadow. */
export const CARD = 'rounded-2xl border border-line bg-white';

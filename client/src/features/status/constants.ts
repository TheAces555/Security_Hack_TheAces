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
  /** Translucent row tint (and a slightly stronger one on hover). Text stays on a near-white ground. */
  row: string;
  rank: number;
}

export const SEVERITY_META: Record<Severity, SeverityMeta> = {
  critical: {
    label: 'קריטי',
    icon: OctagonExclamationPoint,
    tag: 'bg-ember-soft text-ember-ink border-ember/40',
    ink: 'text-ember-ink',
    bar: 'bg-ember',
    row: 'bg-ember/[0.07] hover:bg-ember/[0.12]',
    rank: 0,
  },
  high: {
    label: 'גבוה',
    icon: TriangleExclamationPoint,
    tag: 'bg-amber-soft text-amber-ink border-flame/40',
    ink: 'text-amber-ink',
    bar: 'bg-flame',
    row: 'bg-flame/[0.08] hover:bg-flame/[0.14]',
    rank: 1,
  },
  medium: {
    label: 'בינוני',
    icon: CircleExclamationPoint,
    tag: 'bg-brown-soft text-brown-ink border-brown/40',
    ink: 'text-brown-ink',
    bar: 'bg-brown',
    row: 'bg-brown/[0.07] hover:bg-brown/[0.12]',
    rank: 2,
  },
  low: {
    label: 'נמוך',
    icon: Info,
    tag: 'bg-sky-soft text-sky-ink border-sky',
    ink: 'text-sky-ink',
    bar: 'bg-sky',
    row: 'bg-sky/[0.12] hover:bg-sky/[0.2]',
    rank: 3,
  },
  unknown: {
    label: 'לא ידועה',
    icon: Info,
    tag: 'border-line bg-paper text-muted',
    ink: 'text-muted',
    bar: 'bg-line',
    row: 'hover:bg-paper',
    rank: 4,
  },
};

export const REPORTED_SEVERITY_TONE = { 1: 'low', 2: 'low', 3: 'medium', 4: 'high', 5: 'critical' } as const;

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
export const ATTACK_TYPES = [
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

import { isValidImpactValue } from '@ccc/shared';
import type { NewEventInput } from '../types';

export type NewEventErrors = Partial<Record<'title' | 'eventType' | 'occurredAt' | 'observedAt' | 'impactValue' | 'impactBasisTotal', string>>;

/** Allowed clock skew between the operator's device and "now". */
const FUTURE_TOLERANCE_MS = 5 * 60_000;

/** "YYYY-MM-DDTHH:mm" (local time, from datetime-local) → Date, or null when malformed. */
export function parseLocalDateTime(value: string | undefined): Date | null {
  if (!value || value.startsWith('0000-') || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) return null;
  const d = new Date(value); // no offset in the string → parsed as local time
  if (Number.isNaN(d.getTime()) || nowLocalDateTime(d) !== value.slice(0, 16)) return null;
  return d;
}

/** Current local time as a datetime-local value, to the minute. */
export function nowLocalDateTime(now = new Date()): string {
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function validateNewEvent(input: Partial<NewEventInput>): NewEventErrors {
  const errors: NewEventErrors = {};
  if (!input.title?.trim()) errors.title = 'יש להזין שם לאירוע';
  if (!input.eventType) errors.eventType = 'יש לבחור סוג אירוע';
  if (input.occurredAt) {
    const at = parseLocalDateTime(input.occurredAt);
    if (!at) errors.occurredAt = 'תאריך או שעה לא תקינים';
    else if (at.getTime() > Date.now() + FUTURE_TOLERANCE_MS) errors.occurredAt = 'מועד תחילת האירוע לא יכול להיות בעתיד';
  }
  if (input.observedAt) {
    const at = parseLocalDateTime(input.observedAt);
    if (!at) errors.observedAt = 'תאריך או שעת תצפית לא תקינים';
    else if (at.getTime() > Date.now() + FUTURE_TOLERANCE_MS) errors.observedAt = 'מועד התצפית לא יכול להיות בעתיד';
  }
  if (input.impactValue?.trim() && !isValidImpactValue(Number(input.impactValue), input.impactUnit || null)) {
    errors.impactValue = input.impactUnit === 'PERCENT' ? 'יש להזין אחוז בין 0 ל־100' : 'יש להזין כמות תקינה ביחידת המידה שנבחרה';
  }
  if (input.impactUnit && input.impactUnit !== 'PERCENT' && input.impactBasisTotal?.trim()) {
    const total = Number(input.impactBasisTotal);
    if (!input.impactBasis?.trim()) errors.impactBasisTotal = 'יש לתאר את בסיס ההשוואה';
    else if (!input.impactValue?.trim() || !isValidImpactValue(total, input.impactUnit) || total <= 0 || total < Number(input.impactValue)) {
      errors.impactBasisTotal = 'יש להזין כמות כוללת חיובית שאינה קטנה מהכמות שנפגעה';
    }
  }
  return errors;
}

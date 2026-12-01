import type { NewEventInput } from '../types';

export type NewEventErrors = Partial<Record<'title' | 'category' | 'severity' | 'location' | 'occurredAt', string>>;

/** Allowed clock skew between the operator's device and "now". */
const FUTURE_TOLERANCE_MS = 5 * 60_000;
const MAX_AGE_MS = 30 * 24 * 60 * 60_000;

/** "YYYY-MM-DDTHH:mm" (local time, from datetime-local) → Date, or null when malformed. */
export function parseLocalDateTime(value: string | undefined): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) return null;
  const d = new Date(value); // no offset in the string → parsed as local time
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Current local time as a datetime-local value, to the minute. */
export function nowLocalDateTime(now = new Date()): string {
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function validateNewEvent(input: Partial<NewEventInput>): NewEventErrors {
  const errors: NewEventErrors = {};
  if (!input.title?.trim()) errors.title = 'יש להזין שם לאירוע';
  else if (input.title.trim().length < 3) errors.title = 'שם האירוע קצר מדי';
  if (!input.category?.trim()) errors.category = 'יש לבחור סוג תקיפה';
  if (!input.severity) errors.severity = 'יש לבחור רמת חומרה';
  if (!input.location?.trim()) errors.location = 'יש להזין מיקום';
  const at = parseLocalDateTime(input.occurredAt);
  if (!input.occurredAt) errors.occurredAt = 'יש להזין את מועד התקיפה';
  else if (!at) errors.occurredAt = 'תאריך או שעה לא תקינים';
  else if (at.getTime() > Date.now() + FUTURE_TOLERANCE_MS) errors.occurredAt = 'מועד התקיפה לא יכול להיות בעתיד';
  else if (at.getTime() < Date.now() - MAX_AGE_MS) errors.occurredAt = 'מועד התקיפה מוקדם מ־30 יום';
  return errors;
}

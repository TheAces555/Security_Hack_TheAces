import { isValidCode } from '../mock/presets';
import type { NewEventInput } from '../types';

export type NewEventErrors = Partial<Record<'title' | 'category' | 'severity' | 'location' | 'deptCode', string>>;

export function validateNewEvent(input: Partial<NewEventInput>): NewEventErrors {
  const errors: NewEventErrors = {};
  if (!input.title?.trim()) errors.title = 'יש להזין שם לאירוע';
  else if (input.title.trim().length < 3) errors.title = 'שם האירוע קצר מדי';
  if (!input.category?.trim()) errors.category = 'יש לבחור סוג תקיפה';
  if (!input.severity) errors.severity = 'יש לבחור רמת חומרה';
  if (!input.location?.trim()) errors.location = 'יש להזין מיקום';
  if (input.deptCode != null && !isValidCode(input.deptCode)) errors.deptCode = 'קוד גורם לא תקין';
  return errors;
}

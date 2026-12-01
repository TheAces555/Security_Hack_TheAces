export interface RelativeParts {
  /** Hebrew text before the number (or the whole phrase when there is no number). */
  before: string;
  value?: string;
  after?: string;
}

/** "לפני 3 דקות" split into parts so the number can be wrapped in <bdi>. */
export function relativeParts(iso: string, now: number): RelativeParts {
  const diffMin = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
  if (diffMin < 1) return { before: 'לפני פחות מדקה' };
  if (diffMin === 1) return { before: 'לפני דקה' };
  if (diffMin === 2) return { before: 'לפני שתי דקות' };
  if (diffMin < 60) return { before: 'לפני', value: String(diffMin), after: 'דקות' };
  const hours = Math.floor(diffMin / 60);
  if (hours === 1) return { before: 'לפני שעה' };
  if (hours === 2) return { before: 'לפני שעתיים' };
  if (hours < 24) return { before: 'לפני', value: String(hours), after: 'שעות' };
  const days = Math.floor(hours / 24);
  if (days === 1) return { before: 'אתמול' };
  return { before: 'לפני', value: String(days), after: 'ימים' };
}

export function relativeText(iso: string, now: number): string {
  const p = relativeParts(iso, now);
  return [p.before, p.value, p.after].filter(Boolean).join(' ');
}

const timeFmt = new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit', hour12: false });
const fullFmt = new Intl.DateTimeFormat('he-IL', { dateStyle: 'full', timeStyle: 'medium', hour12: false });

export const formatClockTime = (iso: string) => timeFmt.format(new Date(iso));
export const formatFull = (iso: string) => fullFmt.format(new Date(iso));

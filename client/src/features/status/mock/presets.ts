// temporary – replace with shared presets after merge
// (shared/ does not exist yet. Foundation will own the canonical city/department presets.)
import type { City, Department } from '../types';

/** City and department codes are 6-digit strings. Never parseInt them. */
export const CODE_PATTERN = /^\d{6}$/;

export function isValidCode(code: unknown): code is string {
  return typeof code === 'string' && CODE_PATTERN.test(code);
}

export const DEPARTMENTS = {
  police: { code: '000000', name: 'משטרת ישראל', shortName: 'משטרה' },
  ambulance: { code: '111111', name: 'מגן דוד אדום', shortName: 'מד״א' },
  // TODO: confirm code with registration team
  fire: { code: '222222', name: 'כבאות והצלה', shortName: 'כבאות' },
  // TODO: confirm code with registration team
  municipal106: { code: '333333', name: 'מוקד עירוני 106', shortName: 'מוקד 106' },
  // TODO: confirm code with registration team
  electric: { code: '444444', name: 'חברת החשמל', shortName: 'חברת החשמל' },
  // TODO: confirm code with registration team
  water: { code: '555555', name: 'תאגיד המים', shortName: 'תאגיד המים' },
  // TODO: confirm code with registration team
  soc: { code: '666666', name: 'מרכז אבטחת מידע עירוני (SOC)', shortName: 'SOC' },
  // TODO: confirm code with registration team
  community: { code: '777777', name: 'צוות קהילה', shortName: 'קהילה' },
  // TODO: confirm code with registration team
  hazmat: { code: '888888', name: 'יחידת חומ״ס', shortName: 'חומ״ס' },
  // TODO: confirm code with registration team
  it: { code: '999999', name: 'אגף מערכות מידע', shortName: 'IT' },
  // TODO: confirm code with registration team
  traffic: { code: '101010', name: 'אגף תנועה ותחבורה', shortName: 'תנועה' },
  // TODO: confirm code with registration team
  cert: { code: '131313', name: 'CERT לאומי', shortName: 'CERT' },
} as const satisfies Record<string, Department>;

export const DEPARTMENT_LIST: Department[] = Object.values(DEPARTMENTS);

export function getDepartment(code: string | null | undefined): Department | undefined {
  if (!isValidCode(code)) return undefined;
  return DEPARTMENT_LIST.find((d) => d.code === code);
}

// Names follow CLAUDE.md (verify against the CBS locality table).
export const CITIES = {
  beerSheva: { code: '000001', name: 'באר שבע' },
  ashdod: { code: '000002', name: 'אשדוד' },
} as const satisfies Record<string, City>;

export const CITY_LIST: City[] = Object.values(CITIES);

export function getCity(code: string | null | undefined): City | undefined {
  if (!isValidCode(code)) return undefined;
  return CITY_LIST.find((c) => c.code === code);
}

// Fail fast in dev if a preset code is ever malformed.
if (import.meta.env.DEV) {
  for (const item of [...DEPARTMENT_LIST, ...CITY_LIST]) {
    if (!isValidCode(item.code)) console.error(`[status] invalid 6-digit code: "${item.code}" (${item.name})`);
  }
}

// Mock seed data. Only the mock repository may import this file. UI goes through useStatusData().
import { CITIES, DEPARTMENTS } from './presets';
import type { CrisisEvent, IncomingReport } from '../types';

type Seed<T, K extends keyof T> = Omit<T, K> & { minutesAgo: number };

// City 000001: the 5 events from docs/status-design-spec.md.
const CITY_1_EVENTS: Seed<CrisisEvent, 'updatedAt'>[] = [
  {
    id: 'INC-2847',
    cityCode: CITIES.beerSheva.code,
    title: 'שריפה במתחם התעשייה הצפוני',
    category: 'שריפה',
    severity: 'critical',
    emergencyLevel: 4,
    status: 'in_progress',
    deptCode: DEPARTMENTS.fire.code,
    teamName: 'צוות כיבוי אלפא',
    location: 'אזור התעשייה, חיפה',
    description: 'שריפה פעילה במבנה אחסון, סכנת התפשטות למבנים סמוכים.',
    minutesAgo: 3,
    linkedReportIds: ['RPT-5118'],
  },
  {
    id: 'INC-2846',
    cityCode: CITIES.beerSheva.code,
    title: 'הפסקת חשמל נרחבת',
    category: 'תשתיות',
    severity: 'high',
    emergencyLevel: 3,
    status: 'in_progress',
    deptCode: DEPARTMENTS.electric.code,
    teamName: 'צוות תשתיות 2',
    location: 'שכונות ד׳ ו־ה׳',
    minutesAgo: 8,
    linkedReportIds: [],
  },
  {
    id: 'INC-2842',
    cityCode: CITIES.beerSheva.code,
    title: 'חסימת ציר בעקבות מפולת',
    category: 'תחבורה',
    severity: 'medium',
    status: 'received',
    deptCode: null,
    location: 'ציר גישה 4',
    minutesAgo: 14,
    linkedReportIds: [],
  },
  {
    id: 'INC-2839',
    cityCode: CITIES.beerSheva.code,
    title: 'דליפת חומר מסוכן',
    category: 'חומ״ס',
    severity: 'high',
    emergencyLevel: 2,
    status: 'monitoring',
    deptCode: DEPARTMENTS.hazmat.code,
    teamName: 'יחידת חומ״ס',
    location: 'מסוף המכליות, אזור התעשייה',
    minutesAgo: 22,
    linkedReportIds: [],
  },
  {
    id: 'INC-2835',
    cityCode: CITIES.beerSheva.code,
    title: 'פינוי בית ספר אורנים',
    category: 'אוכלוסייה',
    severity: 'low',
    status: 'resolved',
    deptCode: DEPARTMENTS.community.code,
    teamName: 'צוות קהילה',
    location: 'בית ספר אורנים',
    minutesAgo: 41,
    linkedReportIds: [],
  },
];

// City 000002: must never be visible to city 000001.
const CITY_2_EVENTS: Seed<CrisisEvent, 'updatedAt'>[] = [
  {
    id: 'INC-3104',
    cityCode: CITIES.ashdod.code,
    title: 'פיצוץ בקו מים ראשי',
    category: 'תשתיות',
    severity: 'high',
    emergencyLevel: 3,
    status: 'in_progress',
    deptCode: DEPARTMENTS.water.code,
    teamName: 'צוות תחזוקה מערבי',
    location: 'רובע ג׳, רחוב הרצל',
    minutesAgo: 5,
    linkedReportIds: [],
  },
  {
    id: 'INC-3102',
    cityCode: CITIES.ashdod.code,
    title: 'תאונת שרשרת בכניסה לעיר',
    category: 'תחבורה',
    severity: 'high',
    status: 'received',
    deptCode: DEPARTMENTS.police.code,
    location: 'מחלף אשדוד צפון',
    minutesAgo: 11,
    linkedReportIds: [],
  },
  {
    id: 'INC-3099',
    cityCode: CITIES.ashdod.code,
    title: 'שיבוש בשירותי המוקד העירוני',
    category: 'סייבר – השפעה על שירותים',
    severity: 'medium',
    status: 'monitoring',
    deptCode: DEPARTMENTS.soc.code,
    teamName: 'צוות SOC',
    location: 'בניין העירייה',
    minutesAgo: 26,
    linkedReportIds: [],
  },
  {
    id: 'INC-3095',
    cityCode: CITIES.ashdod.code,
    title: 'התקהלות חריגה בטיילת',
    category: 'אוכלוסייה',
    severity: 'low',
    status: 'resolved',
    deptCode: DEPARTMENTS.police.code,
    teamName: 'סיור מרחב חוף',
    location: 'טיילת לידו',
    minutesAgo: 52,
    linkedReportIds: [],
  },
];

const CITY_1_REPORTS: Seed<IncomingReport, 'receivedAt'>[] = [
  {
    id: 'RPT-5121',
    cityCode: CITIES.beerSheva.code,
    sourceDeptCode: DEPARTMENTS.fire.code,
    sourceLabel: 'מוקד 102 / צוות שטח 7',
    text: 'האש התפשטה למחסן המזרחי. נדרשת תגבורת מיידית של שני צוותים.',
    severity: 'critical',
    minutesAgo: 2,
  },
  {
    id: 'RPT-5120',
    cityCode: CITIES.beerSheva.code,
    sourceDeptCode: DEPARTMENTS.electric.code,
    sourceLabel: 'חברת החשמל',
    text: 'זוהתה פגיעה בשנאי מרכזי. זמן משוער לחידוש אספקה: כ־45 דקות.',
    severity: 'high',
    minutesAgo: 6,
  },
  {
    id: 'RPT-5119',
    cityCode: CITIES.beerSheva.code,
    // Municipal cameras are run by the municipal hub. TODO: confirm source department with registration team.
    sourceDeptCode: DEPARTMENTS.municipal106.code,
    sourceLabel: 'מצלמות עירוניות / AI',
    text: 'עומס תנועה חריג מתפתח בציר פרויד לכיוון מערב.',
    severity: 'medium',
    minutesAgo: 9,
  },
  {
    id: 'RPT-5118',
    cityCode: CITIES.beerSheva.code,
    sourceDeptCode: DEPARTMENTS.ambulance.code,
    sourceLabel: 'מד״א',
    text: 'שלושה נפגעים קל פונו מהמתחם. אין צורך בתגבור רפואי בשלב זה.',
    severity: 'low',
    minutesAgo: 13,
    linkedEventId: 'INC-2847',
  },
];

const CITY_2_REPORTS: Seed<IncomingReport, 'receivedAt'>[] = [
  {
    id: 'RPT-6210',
    cityCode: CITIES.ashdod.code,
    sourceDeptCode: DEPARTMENTS.water.code,
    sourceLabel: 'תאגיד המים',
    text: 'לחץ המים ברובע ג׳ ירד ב־60%. צפויה הפסקת אספקה לכ־400 משקי בית.',
    severity: 'high',
    minutesAgo: 4,
  },
  {
    id: 'RPT-6209',
    cityCode: CITIES.ashdod.code,
    sourceDeptCode: DEPARTMENTS.police.code,
    sourceLabel: 'משטרה / סיור 12',
    text: 'הנתיב הימני במחלף הצפוני חסום. מבקשים הכוונת תנועה עירונית.',
    severity: 'medium',
    minutesAgo: 10,
  },
];

function minutesAgoIso(minutes: number, now: number): string {
  return new Date(now - minutes * 60_000).toISOString();
}

export function seedEvents(now = Date.now()): CrisisEvent[] {
  return [...CITY_1_EVENTS, ...CITY_2_EVENTS].map(({ minutesAgo, ...e }) => ({
    ...e,
    linkedReportIds: [...e.linkedReportIds],
    updatedAt: minutesAgoIso(minutesAgo, now),
  }));
}

export function seedReports(now = Date.now()): IncomingReport[] {
  return [...CITY_1_REPORTS, ...CITY_2_REPORTS].map(({ minutesAgo, ...r }) => ({
    ...r,
    receivedAt: minutesAgoIso(minutesAgo, now),
  }));
}

/** Pool of realistic reports the mock "live feed" pushes every ~25 s, per city. */
export const LIVE_REPORT_POOL: Record<string, Array<Omit<IncomingReport, 'id' | 'cityCode' | 'receivedAt'>>> = {
  [CITIES.beerSheva.code]: [
    {
      sourceDeptCode: DEPARTMENTS.fire.code,
      sourceLabel: 'כבאות / צוות שטח 3',
      text: 'קו מים שני נפרס בצד הצפוני של המתחם. ההתפשטות נבלמה חלקית.',
      severity: 'high',
    },
    {
      sourceDeptCode: DEPARTMENTS.police.code,
      sourceLabel: 'משטרה / ניידת 21',
      text: 'הוצב מחסום בכניסה לאזור התעשייה. התנועה מופנית לציר החלופי.',
      severity: 'medium',
    },
    {
      sourceDeptCode: DEPARTMENTS.municipal106.code,
      sourceLabel: 'מוקד 106',
      text: 'התקבלו 14 פניות תושבים על ריח עשן בשכונה הסמוכה למתחם.',
      severity: 'medium',
    },
    {
      sourceDeptCode: DEPARTMENTS.electric.code,
      sourceLabel: 'חברת החשמל',
      text: 'גנרטור נייד חובר למרכז הרפואי השכונתי. האספקה שם חודשה.',
      severity: 'low',
    },
    {
      sourceDeptCode: DEPARTMENTS.ambulance.code,
      sourceLabel: 'מד״א',
      text: 'כונן נוסף הוצב בנקודת האיסוף הדרומית למקרה של פינוי נוסף.',
      severity: 'low',
    },
    {
      sourceDeptCode: DEPARTMENTS.soc.code,
      sourceLabel: 'SOC עירוני',
      text: 'אתר התשלומים העירוני איטי. אין פגיעה בשירותי החירום.',
      severity: 'medium',
    },
  ],
  [CITIES.ashdod.code]: [
    {
      sourceDeptCode: DEPARTMENTS.water.code,
      sourceLabel: 'תאגיד המים',
      text: 'צוות התיקון הגיע למקום. צפי לחידוש אספקה חלקי תוך שעה.',
      severity: 'medium',
    },
    {
      sourceDeptCode: DEPARTMENTS.ambulance.code,
      sourceLabel: 'מד״א',
      text: 'שני פצועים קל טופלו במקום בתאונה במחלף הצפוני.',
      severity: 'low',
    },
  ],
};

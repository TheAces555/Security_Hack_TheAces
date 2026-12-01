// Mock seed data. Only the mock repository may import this file. UI goes through useStatusData().
//
// Scenario (hackathon Challenge 3, "Unified Crisis Command Center"): at about 10:20 the city is hit by
// several cyber incidents at once, each one hurting a different city service. Incidents arrive already
// detected (no cyber detection here) and are written for a municipal commander: what happened and which
// service it hurts. Never raw IPs, malware names or logs.
//
// The severity/status pattern of the 5 events for city 000001 matches the design spec, so the
// summary cards still read 24 / 3 / 9 / 5 / 7 at start.
import { CITIES, DEPARTMENTS } from './presets';
import type { CrisisEvent, IncomingReport } from '../types';

type Seed<T, K extends keyof T> = Omit<T, K> & { minutesAgo: number };

// City 000001
const CITY_1_EVENTS: Seed<CrisisEvent, 'updatedAt'>[] = [
  {
    id: 'INC-2847',
    cityCode: CITIES.beerSheva.code,
    title: 'מתקפת כופר על מערכות המוקד העירוני',
    category: 'כופר',
    severity: 'critical',
    emergencyLevel: 4,
    status: 'in_progress',
    deptCode: DEPARTMENTS.soc.code,
    teamName: 'SOC עירוני – משמרת א׳',
    location: 'חדר השרתים, בניין העירייה',
    affectedServices: ['מוקד 106', 'קליטת פניות תושבים'],
    description: 'שרתי המוקד מוצפנים. פניות תושבים נקלטות ידנית בטלפון.',
    minutesAgo: 3,
    linkedReportIds: ['RPT-5118'],
  },
  {
    id: 'INC-2846',
    cityCode: CITIES.beerSheva.code,
    title: 'שיבוש בבקרי הרמזורים בציר הצפוני',
    category: 'השבתת מערכות IoT',
    severity: 'high',
    emergencyLevel: 3,
    status: 'in_progress',
    deptCode: DEPARTMENTS.traffic.code,
    teamName: 'צוות תנועה + SOC',
    location: 'ציר הכניסה הצפוני',
    affectedServices: ['רמזורים', 'צירי פינוי לבתי החולים'],
    minutesAgo: 8,
    linkedReportIds: [],
  },
  {
    id: 'INC-2842',
    cityCode: CITIES.beerSheva.code,
    title: 'הודעה קולית מזויפת בשם ראש העירייה',
    category: 'דיסאינפורמציה / Deepfake',
    severity: 'medium',
    status: 'received',
    deptCode: null,
    location: 'רשתות חברתיות ומערכת חייגן',
    affectedServices: ['הודעות לתושבים', 'אמון הציבור'],
    minutesAgo: 14,
    linkedReportIds: [],
  },
  {
    id: 'INC-2839',
    cityCode: CITIES.beerSheva.code,
    title: 'ניסיון חדירה למערכת השליטה של תחנות השאיבה',
    category: 'חדירה למערכות שליטה',
    severity: 'high',
    emergencyLevel: 2,
    status: 'monitoring',
    deptCode: DEPARTMENTS.water.code,
    teamName: 'תאגיד המים + SOC',
    location: 'תחנת שאיבה מזרח',
    affectedServices: ['אספקת מים'],
    description: 'הגישה מרחוק נחסמה. אין פגיעה באספקה, נמשך ניטור.',
    minutesAgo: 22,
    linkedReportIds: [],
  },
  {
    id: 'INC-2835',
    cityCode: CITIES.beerSheva.code,
    title: 'אתר מתחזה לתשלום ארנונה',
    category: 'פישינג',
    severity: 'low',
    status: 'resolved',
    deptCode: DEPARTMENTS.it.code,
    teamName: 'צוות IT עירוני',
    location: 'אתר העירייה',
    affectedServices: ['תשלומים מקוונים'],
    description: 'האתר המתחזה הוסר ונשלחה הודעה לתושבים.',
    minutesAgo: 41,
    linkedReportIds: [],
  },
];

// City 000002: must never be visible to city 000001.
const CITY_2_EVENTS: Seed<CrisisEvent, 'updatedAt'>[] = [
  {
    id: 'INC-3104',
    cityCode: CITIES.ashdod.code,
    title: 'הצפת אתר התשלומים העירוני',
    category: 'מניעת שירות (DoS)',
    severity: 'high',
    emergencyLevel: 3,
    status: 'in_progress',
    deptCode: DEPARTMENTS.it.code,
    teamName: 'צוות IT עירוני',
    location: 'אתר העירייה',
    affectedServices: ['תשלומים מקוונים', 'אזור אישי לתושב'],
    minutesAgo: 5,
    linkedReportIds: [],
  },
  {
    id: 'INC-3102',
    cityCode: CITIES.ashdod.code,
    title: 'חשד לדליפת נתוני תושבים מאפליקציית החניה',
    category: 'דליפת מידע',
    severity: 'high',
    status: 'received',
    deptCode: DEPARTMENTS.soc.code,
    location: 'אפליקציית החניה העירונית',
    affectedServices: ['חניה עירונית', 'פרטיות תושבים'],
    minutesAgo: 11,
    linkedReportIds: [],
  },
  {
    id: 'INC-3099',
    cityCode: CITIES.ashdod.code,
    title: 'השתלטות על תיבת דואר של מחלקת הרכש',
    category: 'השתלטות על חשבון',
    severity: 'medium',
    status: 'monitoring',
    deptCode: DEPARTMENTS.soc.code,
    teamName: 'צוות SOC',
    location: 'דואר ארגוני',
    affectedServices: ['התכתבות עם ספקים'],
    minutesAgo: 26,
    linkedReportIds: [],
  },
  {
    id: 'INC-3095',
    cityCode: CITIES.ashdod.code,
    title: 'ניסיון פישינג לעובדי העירייה',
    category: 'פישינג',
    severity: 'low',
    status: 'resolved',
    deptCode: DEPARTMENTS.it.code,
    teamName: 'צוות IT עירוני',
    location: 'דואר ארגוני',
    affectedServices: ['דואר ארגוני'],
    minutesAgo: 52,
    linkedReportIds: [],
  },
];

const CITY_1_REPORTS: Seed<IncomingReport, 'receivedAt'>[] = [
  {
    id: 'RPT-5121',
    cityCode: CITIES.beerSheva.code,
    sourceDeptCode: DEPARTMENTS.soc.code,
    sourceLabel: 'SOC עירוני',
    text: 'סימנים להתפשטות הכופר לשרתי מערכת הגבייה. מומלץ לנתק את רשת המוקד מהרשת העירונית.',
    severity: 'critical',
    minutesAgo: 2,
  },
  {
    id: 'RPT-5120',
    cityCode: CITIES.beerSheva.code,
    sourceDeptCode: DEPARTMENTS.traffic.code,
    sourceLabel: 'אגף התנועה / מצלמות עירוניות',
    text: 'בקרי הרמזורים בצומת הכניסה המזרחי אינם מגיבים לפקודות. עומס תנועה מתפתח לכיוון בית החולים.',
    severity: 'high',
    minutesAgo: 6,
  },
  {
    id: 'RPT-5119',
    cityCode: CITIES.beerSheva.code,
    sourceDeptCode: DEPARTMENTS.municipal106.code,
    sourceLabel: 'מוקד 106 (ידני)',
    text: 'עשרות תושבים מדווחים על הודעה קולית שמורה להם להתפנות מהבית. העירייה לא הוציאה הודעה כזו.',
    severity: 'medium',
    minutesAgo: 9,
  },
  {
    id: 'RPT-5118',
    cityCode: CITIES.beerSheva.code,
    sourceDeptCode: DEPARTMENTS.cert.code,
    sourceLabel: 'CERT לאומי',
    text: 'אין לשלם כופר. צוות סיוע לאירוע בדרך ויגיע תוך כשעה.',
    severity: 'low',
    minutesAgo: 13,
    linkedEventId: 'INC-2847',
  },
];

const CITY_2_REPORTS: Seed<IncomingReport, 'receivedAt'>[] = [
  {
    id: 'RPT-6210',
    cityCode: CITIES.ashdod.code,
    sourceDeptCode: DEPARTMENTS.it.code,
    sourceLabel: 'אגף מערכות מידע',
    text: 'אתר התשלומים זמין לסירוגין. כ־60% מניסיונות התשלום נכשלים.',
    severity: 'high',
    minutesAgo: 4,
  },
  {
    id: 'RPT-6209',
    cityCode: CITIES.ashdod.code,
    sourceDeptCode: DEPARTMENTS.soc.code,
    sourceLabel: 'SOC עירוני',
    text: 'פרטי משתמשים של אפליקציית החניה פורסמו בפורום ברשת. נבדק אם המידע עדכני.',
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
    affectedServices: e.affectedServices ? [...e.affectedServices] : undefined,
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
      sourceDeptCode: DEPARTMENTS.soc.code,
      sourceLabel: 'SOC עירוני',
      text: 'שלוש עמדות במוקד בודדו מהרשת. לא נמצאו סימני כופר ברשת החינוך.',
      severity: 'medium',
    },
    {
      sourceDeptCode: DEPARTMENTS.traffic.code,
      sourceLabel: 'אגף התנועה',
      text: 'בקרי הרמזורים בציר הצפוני הועברו להפעלה ידנית. שוטרים מכווינים בשני צמתים.',
      severity: 'low',
    },
    {
      sourceDeptCode: DEPARTMENTS.municipal106.code,
      sourceLabel: 'מוקד 106 (ידני)',
      text: 'עלייה חדה בשיחות לאחר שההודעה המזויפת הופצה ברשתות החברתיות.',
      severity: 'medium',
    },
    {
      sourceDeptCode: DEPARTMENTS.it.code,
      sourceLabel: 'אגף מערכות מידע',
      text: 'הגיבוי האחרון של מערכת הגבייה נבדק ונמצא תקין. אפשר לשחזר תוך כארבע שעות.',
      severity: 'low',
    },
    {
      sourceDeptCode: DEPARTMENTS.water.code,
      sourceLabel: 'תאגיד המים',
      text: 'הגישה מרחוק לתחנות השאיבה תישאר חסומה עד לבדיקת ה־SOC. ההפעלה עוברת לצוות במקום.',
      severity: 'low',
    },
    {
      sourceDeptCode: DEPARTMENTS.cert.code,
      sourceLabel: 'CERT לאומי',
      text: 'פעילות דומה אותרה בשתי רשויות נוספות. מומלץ לחסום גישה מרחוק של עובדים עד להודעה חדשה.',
      severity: 'high',
    },
  ],
  [CITIES.ashdod.code]: [
    {
      sourceDeptCode: DEPARTMENTS.it.code,
      sourceLabel: 'אגף מערכות מידע',
      text: 'ספק האחסון הפעיל הגנה מפני הצפה. אתר התשלומים חוזר לפעול בהדרגה.',
      severity: 'medium',
    },
    {
      sourceDeptCode: DEPARTMENTS.soc.code,
      sourceLabel: 'SOC עירוני',
      text: 'סיסמאות כל משתמשי אפליקציית החניה אופסו. נשלחה הודעה לתושבים.',
      severity: 'low',
    },
  ],
};

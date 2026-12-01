// Static mock values for the stat cards, AI insights and summary offsets.
// Layout from docs/status-design-spec.md, content converted to the Challenge 3 cyber scenario.
// Only the mock repository may import this file.
import { CITIES } from './presets';
import type { StatusOverview } from '../types';

export function seedOverviews(now = Date.now()): StatusOverview[] {
  return [
    {
      cityCode: CITIES.beerSheva.code,
      // 5 active events + 19 earlier events = 24 at start (spec).
      historicalTotal: 19,
      // Active list contributes 1 / 2 / 1 / 1 -> cards read 3 / 9 / 5 / 7 at start (spec).
      historicalCounts: { critical: 2, inProgress: 7, received: 4, resolved: 6 },
      opsRoomActiveCount: 3,
      systemUptimePercent: 99.98,
      responseTimes: [
        { id: 'soc', label: 'SOC עירוני', time: '04:12', trend: 'down', changePercent: 18 },
        { id: 'it', label: 'צוות IT', time: '05:08', trend: 'down', changePercent: 7 },
        { id: 'vendors', label: 'ספקים חיצוניים', time: '08:21', trend: 'flat', changePercent: 0 },
      ],
      sectorLoad: [
        // Service impact: share of the service that is down or degraded right now.
        { id: 'hotline', label: 'מוקד 106', percent: 82 },
        { id: 'traffic', label: 'רמזורים ותנועה', percent: 48 },
        { id: 'billing', label: 'גבייה ותשלומים', percent: 31 },
      ],
      teamReadiness: {
        readinessPercent: 87,
        rows: [
          { id: 'available', label: 'זמינים', count: 18, tone: 'sage' },
          { id: 'active', label: 'בפעילות', count: 12, tone: 'sky' },
          { id: 'resting', label: 'בהתרעננות', count: 4, tone: 'brown' },
        ],
      },
      aiInsights: {
        updatedAt: new Date(now - 60_000).toISOString(),
        riskAssessment: { text: 'קיים סיכוי של {percent} שהכופר יתפשט למערכת הגבייה בשעה הקרובה', percent: 78 },
        relatedEvents: 'שיבוש הרמזורים וההודעה המזויפת עלולים ליצור פינוי לא מתוכנן ועומס בצירים',
        recommendedPriority: 'ניתוק רשת המוקד, הפעלת מוקד ידני חלופי והכוונת תנועה בציר הצפוני',
      },
    },
    {
      cityCode: CITIES.ashdod.code,
      historicalTotal: 9,
      historicalCounts: { critical: 1, inProgress: 3, received: 2, resolved: 3 },
      opsRoomActiveCount: 1,
      systemUptimePercent: 99.95,
      responseTimes: [
        { id: 'soc', label: 'SOC עירוני', time: '05:40', trend: 'flat', changePercent: 0 },
        { id: 'it', label: 'צוות IT', time: '06:02', trend: 'down', changePercent: 4 },
        { id: 'vendors', label: 'ספקים חיצוניים', time: '11:15', trend: 'up', changePercent: 9 },
      ],
      sectorLoad: [
        { id: 'payments', label: 'תשלומים מקוונים', percent: 64 },
        { id: 'parking', label: 'חניה עירונית', percent: 37 },
        { id: 'mail', label: 'דואר ארגוני', percent: 22 },
      ],
      teamReadiness: {
        readinessPercent: 91,
        rows: [
          { id: 'available', label: 'זמינים', count: 14, tone: 'sage' },
          { id: 'active', label: 'בפעילות', count: 6, tone: 'sky' },
          { id: 'resting', label: 'בהתרעננות', count: 2, tone: 'brown' },
        ],
      },
      aiInsights: {
        updatedAt: new Date(now - 3 * 60_000).toISOString(),
        riskAssessment: { text: 'קיים סיכוי של {percent} שהמידע שדלף ישמש לפישינג ממוקד נגד תושבים', percent: 41 },
        relatedEvents: 'הצפת אתר התשלומים החלה זמן קצר לאחר פרסום הנתונים מאפליקציית החניה',
        recommendedPriority: 'הודעה לתושבים על הדליפה ותיעדוף החזרת אתר התשלומים',
      },
    },
  ];
}

// Static mock values for the stat cards, AI insights and summary offsets (from docs/status-design-spec.md).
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
        { id: 'fire', label: 'כיבוי והצלה', time: '04:12', trend: 'down', changePercent: 18 },
        { id: 'ems', label: 'רפואה דחופה', time: '05:08', trend: 'down', changePercent: 7 },
        { id: 'infra', label: 'תשתיות', time: '08:21', trend: 'flat', changePercent: 0 },
      ],
      sectorLoad: [
        { id: 'north', label: 'צפון', percent: 82 },
        { id: 'center', label: 'מרכז', percent: 48 },
        { id: 'south', label: 'דרום', percent: 31 },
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
        riskAssessment: { text: 'קיים סיכוי של {percent} להתפשטות השריפה למבנה סמוך', percent: 78 },
        relatedEvents: 'הפסקת החשמל עשויה להשפיע על יכולת הפינוי באזור',
        recommendedPriority: 'תגבור כיבוי בצפון המתחם ופינוי ציר גישה 4',
      },
    },
    {
      cityCode: CITIES.ashdod.code,
      historicalTotal: 9,
      historicalCounts: { critical: 1, inProgress: 3, received: 2, resolved: 3 },
      opsRoomActiveCount: 1,
      systemUptimePercent: 99.95,
      responseTimes: [
        { id: 'fire', label: 'כיבוי והצלה', time: '05:40', trend: 'flat', changePercent: 0 },
        { id: 'ems', label: 'רפואה דחופה', time: '06:02', trend: 'down', changePercent: 4 },
        { id: 'infra', label: 'תשתיות', time: '11:15', trend: 'up', changePercent: 9 },
      ],
      sectorLoad: [
        { id: 'north', label: 'צפון', percent: 64 },
        { id: 'center', label: 'מרכז', percent: 37 },
        { id: 'south', label: 'דרום', percent: 22 },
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
        riskAssessment: { text: 'קיים סיכוי של {percent} להרחבת הפסקת המים לרובע ד׳', percent: 41 },
        relatedEvents: 'החסימה במחלף הצפוני מאטה את הגעת צוותי התיקון',
        recommendedPriority: 'הכוונת תנועה במחלף הצפוני ותיעדוף צוות המים',
      },
    },
  ];
}

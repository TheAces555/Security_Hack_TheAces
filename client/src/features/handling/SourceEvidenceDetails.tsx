import { REPORTED_SOURCE_HE, REPORTED_VERIFICATION_LEVEL_HE, type SourceEvidence } from "@ccc/shared";
import { formatDateTime, Num } from "../../lib/format.tsx";

const channels = { MANUAL: "עירייה", API: "API של גוף חיצוני", PORTAL: "פורטל גוף חיצוני", SIMULATOR: "סימולטור" } as const;

export function SourceEvidenceDetails({ evidence, asOf, agencyNames }: {
  evidence: SourceEvidence;
  asOf: string;
  agencyNames?: ReadonlyMap<string, string>;
}) {
  if (!evidence.reports.length) return <p className="text-ink-3">אין דיווחים משויכים לבדיקת מקורות.</p>;
  return <details className="rounded-lg border border-line p-3">
    <summary className="cursor-pointer font-semibold text-ink">מקורות דיווח ואימות</summary>
    <p className="mt-2 text-xs text-ink-2">
      <Num>{evidence.independentSources}</Num> קבוצות מקור מזוהות · <Num>{evidence.corroboratedClaims}</Num> טענות תואמות בין מקורות באותו מועד תצפית
      {evidence.unknownSourceReports > 0 && <> · <Num>{evidence.unknownSourceReports}</Num> דיווחים עם מקור שאינו מזוהה כעצמאי</>}
    </p>
    <p className="mt-1 text-xs text-ink-3">התאמה בין דיווחים מסייעת בהצלבה. אימות פגיעה נרשם בתצפית מפורשת.</p>
    <ul className="mt-2 divide-y divide-line text-xs text-ink-2">
      {evidence.reports.map((report) => {
        const elapsed = report.observedAt ? Math.floor((Date.parse(asOf) - Date.parse(report.observedAt)) / 60_000) : null;
        const identity = report.agencyId ? agencyNames?.get(report.agencyId) ?? `גוף מזוהה ${report.agencyId.slice(0, 8)}` : channels[report.channel];
        return <li key={report.reportId} className="space-y-1 py-2">
          <p className="font-semibold text-ink">{report.titleHe} · {identity}</p>
          <p>משקל מקור · {report.confidence === null ? "לא ידוע" : <Num>{Math.round(report.confidence * 100)}%</Num>} · רמת אימות מדווחת · {report.verificationLevel ? REPORTED_VERIFICATION_LEVEL_HE[report.verificationLevel] : "לא ידועה"}</p>
          {report.reportedSource && <p>מקור כפי שנמסר בדיווח · {REPORTED_SOURCE_HE[report.reportedSource]}</p>}
          <p>נקלט ב־<Num>{formatDateTime(report.receivedAt)}</Num> · {report.observedAt ? <>תצפית <Num>{formatDateTime(report.observedAt)}</Num>
            {elapsed !== null && Number.isFinite(elapsed) && (elapsed >= 0 ? <> · לפני <Num>{elapsed}</Num> דקות במועד ההערכה</> : " · מאוחר ממועד ההערכה")}</> : "מועד תצפית חסר"}</p>
        </li>;
      })}
    </ul>
  </details>;
}

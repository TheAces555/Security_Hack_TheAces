import { RISK_LEVEL_HE, type ExerciseBriefingView, type SyntheticIncidentAdvice } from "@ccc/shared";
import { Button, Panel } from "../../app/ui.tsx";
import { formatDateTime, Num } from "../../lib/format.tsx";
import { RecommendationSources } from "./RecommendationSources.tsx";
import { SourceEvidenceDetails } from "./SourceEvidenceDetails.tsx";

const statusText: Record<SyntheticIncidentAdvice["workerStatus"], string> = {
  waiting: "התקבל · ממתין להפקה אוטומטית", unconfigured: "התקבל · תור ההמלצות אינו זמין בסביבה זו.",
  working: "בטיפול · מעריך את תמונת המצב",
  failed: "בטיפול · ההפקה האחרונה נכשלה, ניסיון נוסף מתוזמן.",
  expired: "בטיפול · ממתין לבדיקה חוזרת אוטומטית של הראיות.",
  ready: "טופל · ההמלצות עדכניות", closed: "טופל · האירוע סגור, ההיסטוריה זמינה לעיון.",
  archived: "טופל · המלצות ואישורים מהארכיון",
};

const urgencyClass: Record<"critical" | "high" | "medium" | "low" | "unknown", string> = {
  critical: "font-semibold text-risk-critical", high: "font-semibold text-risk-high",
  medium: "text-ink-2", low: "text-ink-2", unknown: "text-ink-2",
};

export function IncidentRecommendationsPanel({ data, failed, canReview, working, approve }: {
  data: SyntheticIncidentAdvice; failed: boolean; canReview: boolean; working: boolean; approve?: (briefingId: string, candidateId: string) => void;
}) {
  const latest = data.history.find((item) => item.current) ?? data.history[0];
  const history = data.history.filter((item) => item !== latest);
  return <Panel title="המלצות AI">
    <div className="space-y-4 p-4 text-sm">
      <p role="status" className="font-medium text-ink-2">{failed ? "לא ניתן לאמת עדכניות כרגע." : statusText[data.workerStatus]}</p>
      {data.updateReasons.length > 0 && <p className="text-xs text-ink-2">סיבת העדכון · {data.updateReasons.join(" · ")}</p>}
      {latest && <BriefingDetails briefing={latest} available={!failed} archived={data.workerStatus === "archived"} canReview={canReview} working={working}
        approve={approve && ((candidateId) => approve(latest.id, candidateId))} />}
      {!latest && <p className="text-ink-3">עדיין אין המלצות שמורות לאירוע.</p>}
      <MissingDetails items={[...new Set([...data.missingInformation, ...(latest?.current ? latest.missingInformation : [])])]} />
      <SourceEvidenceDetails evidence={data.context.sources} asOf={data.criteria.asOf} />
      {history.length > 0 && <details className="rounded-lg border border-line p-3">
        <summary className="cursor-pointer font-semibold">המלצות קודמות ואישורים <Num>({history.length})</Num></summary>
        <div className="mt-3 space-y-4">{history.map((briefing) => <BriefingDetails key={briefing.id}
          briefing={briefing} available={false} archived={data.workerStatus === "archived"} canReview={false} working={false} />)}</div>
      </details>}
    </div>
  </Panel>;
}

function MissingDetails({ items }: { items: readonly string[] }) {
  return items.length > 0 && <section><h3 className="font-semibold">מידע חסר</h3>
    <ul className="mt-1 list-disc space-y-1 ps-5 text-xs text-ink-2">{items.map((item) => <li key={item}>{item}</li>)}</ul>
  </section>;
}

function BriefingDetails({ briefing, available, canReview, working, approve, archived }: {
  briefing: ExerciseBriefingView; available: boolean; archived: boolean; canReview: boolean; working: boolean; approve?: (id: string) => void;
}) {
  const current = briefing.current && available && Date.now() < Date.parse(briefing.expiresAt);
  const context = briefing.eventAdvice;
  const criteria = briefing.engine.criteria.find((item) => item.incidentId === (briefing.modelEventId ?? briefing.eventId));
  return <div className="space-y-3">
    <p className="text-xs text-ink-2">עודכן <Num>{formatDateTime(briefing.generatedAt)}</Num> · {current ? "עדכני" : "לא עדכני, בבדיקה חוזרת"}</p>
    {!available && <MissingDetails items={briefing.missingInformation} />}
    {briefing.status === "insufficient_evidence" && <p>אין כרגע המלצה שמבוססת מספיק על המידע הקיים.</p>}
    {briefing.recommendations.map((item) => {
      const isApproved = briefing.approvedCandidateIds.includes(item.candidateId);
      const proposal = context?.proposals?.find((entry) => entry.candidateId === item.candidateId);
      return <article key={item.candidateId} className="space-y-2 rounded-lg border border-line p-3">
        {proposal
          ? <h3 className="font-semibold text-ink">שלח {proposal.resource} לביצוע: {proposal.task}</h3>
          : <h3 className="font-semibold text-ink">{item.actionHe}</h3>}
        <p className="whitespace-pre-wrap">{item.rationaleHe}</p>
        {context && <p className={`text-xs ${urgencyClass[context.urgency ?? "unknown"]}`}>
          {context.urgency ? `רמת דחיפות: ${RISK_LEVEL_HE[context.urgency]}` : "אין עדיין מספיק מידע כדי לקבוע דחיפות"}
          {context.services.length > 0 && ` · משפיע על: ${context.services.join(", ")}`}
        </p>}
        {context && <details className="rounded-md border border-line px-3 py-1.5 text-xs text-ink-2">
          <summary className="cursor-pointer font-medium text-green-ink">פרטים נוספים ונתוני רקע</summary>
          <div className="mt-2 space-y-2">
            <p>כיסוי מידע <Num>{context.coveragePercent}%</Num> · מקורות עצמאיים <Num>{context.sources.independentSources}</Num> · סתירות פתוחות <Num>{context.openConflicts}</Num></p>
            {briefing.updateReasons?.length ? <p>סיבת העדכון · {briefing.updateReasons.join(" · ")}</p> : null}
            <MissingDetails items={briefing.missingInformation} />
            <SourceEvidenceDetails evidence={context.sources} asOf={criteria?.asOf ?? briefing.engine.risk.asOf} />
          </div>
        </details>}
        <RecommendationSources citations={item.citations} />
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-2">
          <span>{isApproved ? "אושרה בבדיקה אנושית" : current ? "ממתינה לאישור אנושי" : archived ? "לא אושרה" : "אישור חסום עד לעדכון"}</span>
          {!isApproved && canReview && approve && <Button className="h-8" disabled={!current || working} onClick={() => approve(item.candidateId)}>אישור המלצה</Button>}
        </div>
      </article>;
    })}
  </div>;
}

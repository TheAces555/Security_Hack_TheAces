import { RISK_LEVEL_HE, type ExerciseBriefingView, type SyntheticIncidentAdvice } from "@ccc/shared";
import { Button, Panel } from "../../app/ui.tsx";
import { formatDateTime, Num } from "../../lib/format.tsx";
import { RecommendationSources } from "./RecommendationSources.tsx";
import { SourceEvidenceDetails } from "./SourceEvidenceDetails.tsx";

const statusText: Record<SyntheticIncidentAdvice["workerStatus"], string> = {
  waiting: "ממתין להפקה אוטומטית", working: "מעריך את תמונת המצב",
  failed: "ההפקה האחרונה נכשלה. ניסיון נוסף מתוזמן.",
  ready: "ההמלצות עדכניות", closed: "האירוע סגור. ההיסטוריה זמינה לעיון.",
  expired: "תוקף ההמלצות פג. ממתין לבדיקה חוזרת אוטומטית של הראיות.",
  archived: "המלצות ואישורים מהארכיון",
  unconfigured: "תור ההמלצות אינו זמין בסביבה זו.",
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
    <p className="text-xs text-ink-2"><Num>{formatDateTime(briefing.generatedAt)}</Num> · {briefing.providerSkipped ? "בדיקת ראיות" : briefing.mode === "gemini" ? "Gemini עם RAG" : "הדמיית Mock"}
      {" · "}{current ? "עדכניות" : "לא מעודכנות"}</p>
    {briefing.revalidatedAt && <p className="text-xs text-ink-2">בדיקת תוקף אחרונה · <Num>{formatDateTime(briefing.revalidatedAt)}</Num></p>}
    {!available && <MissingDetails items={briefing.missingInformation} />}
    {briefing.status === "insufficient_evidence" && <p>אין פעולה מורשית שנתמכת בראיות הזמינות.</p>}
    {briefing.recommendations.map((item) => {
      const isApproved = briefing.approvedCandidateIds.includes(item.candidateId);
      const proposal = context?.proposals?.find((entry) => entry.candidateId === item.candidateId);
      return <article key={item.candidateId} className="space-y-2 rounded-lg border border-line p-3">
        <h3 className="font-semibold text-ink">{item.actionHe}</h3>
        <p className="whitespace-pre-wrap">{item.rationaleHe}</p>
        {proposal && <p className="text-xs text-ink-2">משימה · {proposal.task} · משאב מוצע · {proposal.resource}</p>}
        {context && <div className="space-y-1 text-xs text-ink-2">
          <p>דחיפות לפי MCDM · {context.urgency ? RISK_LEVEL_HE[context.urgency] : "מידע חלקי מדי"} · כיסוי מידע <Num>{context.coveragePercent}%</Num></p>
          {context.services.length > 0 && <p>שירותים לבדיקה · {context.services.join(", ")}</p>}
          {context.resources.length > 0 && !proposal && <p>משאבים רלוונטיים · {context.resources.join(", ")}</p>}
          <p>מקורות מזוהים · <Num>{context.sources.independentSources}</Num> · סתירות פתוחות · <Num>{context.openConflicts}</Num> · פגיעות מאומתות · <Num>{criteria?.cascade.verified.length ?? "לא ידוע"}</Num></p>
          {briefing.updateReasons?.length ? <p>סיבת העדכון · {briefing.updateReasons.join(" · ")}</p> : null}
        </div>}
        {context && <details className="rounded-md border border-line px-3 py-1.5 text-xs text-ink-2">
          <summary className="cursor-pointer font-medium text-green-ink">מידע ואימות בעת ההפקה</summary>
          <div className="mt-2 space-y-2">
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

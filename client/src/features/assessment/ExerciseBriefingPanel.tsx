import { useEffect, useRef, useState } from "react";
import type { BriefingSupport, DynamicExerciseResponse, DynamicExerciseSummary, ExerciseCandidateSummary } from "@ccc/shared";
import { useAuth } from "../../app/auth.ts";
import { Button, EmptyState, Panel } from "../../app/ui.tsx";
import { api, ApiError } from "../../lib/api.ts";
import { Num } from "../../lib/format.tsx";

const support: Record<BriefingSupport, string> = {
  supported: "נתמך במקורות", partial: "תמיכה חלקית", insufficient_evidence: "אין די ראיות להמלצה",
};
const date = new Intl.DateTimeFormat("he-IL", { dateStyle: "short", timeStyle: "short" });
const number = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 2 });

function briefingError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === "AI_TIMEOUT") return "יצירת התדריך ארכה מעבר לזמן המותר. אפשר לנסות שוב.";
    if (error.code === "AI_RESPONSE_INVALID") return "התקבלה תשובה משירות ה־AI, אך היא נדחתה בבדיקות האימות.";
    if (error.code === "AI_UNAVAILABLE") return "שירות ה־AI אינו זמין כרגע.";
    if (error.code === "AI_INPUT_TOO_LARGE") return "נתוני התרגיל גדולים ממגבלת יצירת התדריך.";
    if (error.code === "AI_BRIEFING_STALE") return "פג תוקף התדריך. יש ליצור תדריך עדכני לפני אישור.";
    if (error.code === "FORBIDDEN") return "אין לך הרשאה לאשר את ההמלצה.";
    if (error.code === "EXERCISE_FULL") return "התרגיל הגיע למגבלת הפעולות.";
    if (error.code === "EXERCISE_PREREQUISITE") return "יש להוסיף קודם את הדיווח הראשון על הפסקת החשמל.";
  }
  return "תדריך התרגיל אינו זמין כרגע.";
}

export function ExerciseBriefingPanel() {
  const role = useAuth((state) => state.me?.profile.role);
  const canReview = role === "city_commander" || role === "admin";
  const [exercises, setExercises] = useState<DynamicExerciseSummary[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void api.get<DynamicExerciseSummary[]>("/exercises").then((rows) => {
      if (!cancelled) {
        setExercises(rows);
        setSelected((current) => current ?? rows[0]?.id ?? null);
      }
    }, () => { if (!cancelled) setError("לא ניתן לטעון את התרגילים."); });
    return () => { cancelled = true; };
  }, []);

  const create = async () => {
    setCreating(true);
    setError(null);
    try {
      const item = await api.post<DynamicExerciseSummary>("/exercises");
      setExercises((rows) => [item, ...(rows ?? [])]);
      setSelected(item.id);
    } catch (failure) { setError(briefingError(failure)); }
    finally { setCreating(false); }
  };

  return <Panel title="תרגילים סינתטיים" action={canReview && <Button onClick={create} disabled={creating || exercises === null && !error}>
    פתיחת תרגיל
  </Button>}>
    {error && <p role="alert" className="px-4 py-2 text-sm text-risk-high">{error}</p>}
    {exercises === null && !error && <EmptyState>טוען תרגילים…</EmptyState>}
    {exercises?.length === 0 && <EmptyState>עדיין אין תרגיל פעיל בעיר</EmptyState>}
    {exercises && exercises.length > 0 && <label className="flex items-center gap-3 p-4 text-sm">
      בחירת תרגיל
      <select className="rounded border border-line bg-surface px-2 py-1" value={selected ?? ""} onChange={(event) => setSelected(event.target.value)}>
        {exercises.map((item) => <option key={item.id} value={item.id}>{date.format(new Date(item.createdAt))} · {item.id.slice(0, 8)}</option>)}
      </select>
    </label>}
    {selected && <div className="p-4 pt-0"><DynamicExercisePanel key={selected} exerciseId={selected} canReview={canReview} /></div>}
  </Panel>;
}

function CatalogueForm({ kind, options, disabled, onSubmit }: {
  kind: "report" | "resource";
  options: Array<{ key: string; label: string }>;
  disabled: boolean;
  onSubmit: (operation: { id: string; kind: "report" | "resource"; key: string }) => Promise<boolean>;
}) {
  const [choice, setChoice] = useState("");
  const operationId = useRef<string | null>(null);
  return <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
    event.preventDefault();
    if (disabled || !choice) return;
    operationId.current ??= crypto.randomUUID();
    void onSubmit({ id: operationId.current, kind, key: choice }).then((saved) => {
      if (saved) { operationId.current = null; setChoice(""); }
    });
  }}>
    <label className="flex flex-col gap-1">
      {kind === "report" ? "אירוע או דיווח מקטלוג התרגיל" : "מצב משאב בתרגיל"}
      <select className="rounded border border-line bg-surface px-2 py-1" value={choice} disabled={disabled} onChange={(event) => {
        operationId.current = null;
        setChoice(event.target.value);
      }}>
        <option value="">בחירה מהקטלוג</option>
        {options.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
      </select>
    </label>
    <Button type="submit" disabled={disabled || !choice}>{kind === "report" ? "הוספת אירוע או דיווח" : "עדכון משאב"}</Button>
  </form>;
}

function DynamicExercisePanel({ exerciseId, canReview }: { exerciseId: string; canReview: boolean }) {
  const path = `/exercises/${exerciseId}`;
  const [data, setData] = useState<DynamicExerciseResponse | null>(null);
  const [work, setWork] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    if (work) return;
    let cancelled = false;
    let pending = false;
    const refresh = async () => {
      if (pending) return;
      pending = true;
      try {
        const result = await api.get<DynamicExerciseResponse>(path);
        if (!cancelled) { setData(result); setLoadFailed(false); }
      } catch {
        if (!cancelled) setLoadFailed(true);
      } finally { pending = false; }
    };
    void refresh();
    const timer = window.setInterval(refresh, 15_000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [path, work]);

  const briefing = data?.briefing;
  const current = briefing?.current && !loadFailed;
  const addOperation = async (operation: { id: string; kind: "report" | "resource"; key: string }) => {
    setError(null);
    setWork("operation");
    try {
      setData(await api.post<DynamicExerciseResponse>(`${path}/operations`, operation));
      return true;
    } catch (failure) { setError(briefingError(failure)); return false; }
    finally { setWork(null); }
  };
  const generate = async () => {
    setError(null);
    setWork("generate");
    try {
      setData(await api.post<DynamicExerciseResponse>(`${path}/briefing`));
    } catch (failure) { setError(briefingError(failure)); }
    finally { setWork(null); }
  };
  const approve = async (candidateId: string) => {
    if (!briefing) return;
    setError(null);
    setWork(candidateId);
    try {
      await api.post(`${path}/decision`, { briefingId: briefing.id, candidateId });
    } catch (failure) { setError(briefingError(failure)); }
    finally { setWork(null); }
  };

  return <Panel title="תדריך AI לתרגיל סינתטי" action={
    <Button onClick={generate} disabled={!data?.enabled || !data.reports.length || work !== null}>
      {work === "generate" ? "יוצר תדריך…" : "יצירת תדריך"}
    </Button>
  }>
    {(error || loadFailed) && <p role="alert" className="border-b border-line px-4 py-2 text-sm text-risk-high">
      {error ?? "לא ניתן לאמת כרגע את עדכניות התדריך."}
    </p>}
    {!data && !loadFailed && <EmptyState>טוען תדריך…</EmptyState>}
    {data && <div className="space-y-3 border-b border-line p-4 text-sm">
      <div className="flex flex-wrap gap-4">
        <CatalogueForm kind="report" options={data.options.reports} disabled={work !== null || !data.canAddOperations} onSubmit={addOperation} />
        {canReview && <CatalogueForm kind="resource" options={data.options.resources} disabled={work !== null || !data.canAddOperations} onSubmit={addOperation} />}
      </div>
      {data.reports.length > 0 && <section>
        <h3 className="font-semibold">דיווחי תרגיל</h3>
        <ul>{data.reports.map((report) => <li key={report.id}>{report.titleHe} · <Num>{report.incidentId}</Num></li>)}</ul>
      </section>}
      {data.contradictions.length > 0 && <section>
        <h3 className="font-semibold">דיווחים סותרים</h3>
        <ul>{data.contradictions.map((item) => <li key={item.id}>{item.descriptionHe}</li>)}</ul>
      </section>}
      <details open>
        <summary className="cursor-pointer font-semibold">תוצאות המנועים בתמונת המצב הנוכחית</summary>
        <ul className="mt-2 space-y-1">
          {data.engine.risk.active.map((event) => <li key={event.incidentId}>
            {event.titleHe} · {event.rank === null || event.score === null ? "ללא דירוג" : <>מקום <Num>{event.rank}</Num>, ציון <Num>{number.format(event.score)}</Num></>}
            {" · "}כיסוי <Num>{number.format(event.coveragePercent)}%</Num> · טווח <Num>{number.format(event.range.min)}–{number.format(event.range.max)}</Num>
            {data.engine.criteria.find((item) => item.incidentId === event.incidentId)?.cascade.possible.map((item) =>
              <span key={item.serviceKey}> · השפעה אפשרית: <Num>{item.path.join(" → ")}</Num></span>)}
          </li>)}
          {data.engine.allocation.ranked.flatMap((event) => [
            ...event.proposals.map((proposal) => <li key={proposal.taskId}>{proposal.taskTitleHe} · משאב מוצע {proposal.resourceNameHe}</li>),
            ...event.shortages.map((shortage) => <li key={shortage.taskId}>{shortage.taskTitleHe} · אין משאב זמין או שמידע הזמינות חסר</li>),
          ])}
        </ul>
      </details>
      {data.missingInformation.length > 0 && <section>
        <h3 className="font-semibold">מידע חסר בתמונת המצב הנוכחית</h3>
        <ul className="list-disc ps-5">{data.missingInformation.map((item) => <li key={item}>{item}</li>)}</ul>
      </section>}
      {!current && <CandidateList title="מועמדים בתמונת המצב הנוכחית" items={data.candidates} />}
    </div>}
    {data && !briefing && <EmptyState>{data.enabled ? "עדיין אין תדריך לתרגיל" : "שירות תדריכי התרגיל אינו מוגדר"}</EmptyState>}
    {briefing && <div className="space-y-4 p-4 text-sm">
      <p className="flex flex-wrap gap-x-3 gap-y-1 text-ink-2">
        <span>{briefing.mode === "mock" ? "הדמיית Mock" : "Gemini עם מקורות"}</span>
        <span>{support[briefing.status]}</span>
        <span>נוצר ב־<time dateTime={briefing.generatedAt}><Num>{date.format(new Date(briefing.generatedAt))}</Num></time></span>
        <span>{loadFailed ? "עדכניות לא ידועה" : current ? "עדכני" : "פג תוקף או שנתוני התרגיל השתנו"}</span>
      </p>
      <p className="text-ink-2">ההמלצות מיועדות לאישור אנושי במסגרת התרגיל בלבד.</p>
      {briefing.coverage && <p>נבחרו <Num>{briefing.coverage.recommended}</Num> מתוך <Num>{briefing.coverage.eligible}</Num> מועמדים כשירים
        {" · "}סה״כ <Num>{briefing.coverage.total}</Num> מועמדים</p>}
      {briefing.recommendations.length > 0 && <section>
        <h3 className="mb-2 font-semibold">המלצות AI שעברו אימות</h3>
        <ol className="divide-y divide-line rounded-lg border border-line">
        {briefing.recommendations.map((item) => {
          const approved = briefing.approvedCandidateIds.includes(item.candidateId);
          return <li className="space-y-2 p-3" key={item.candidateId}>
            <h3 className="font-semibold">{item.actionHe}</h3>
            <p className="whitespace-pre-wrap">{item.rationaleHe}</p>
            <ul className="space-y-2 border-s-2 border-line ps-3 text-xs text-ink-2">
              {item.citations.map((citation, i) => <li key={`${citation.chunkId}-${i}`}>
                {citation.url
                  ? <a className="underline" href={citation.url} target="_blank" rel="noopener noreferrer">{citation.title} · {citation.locator}</a>
                  : <span>{citation.title} · {citation.locator}</span>}
                <blockquote className="mt-1" dir="auto">“{citation.quote}”</blockquote>
              </li>)}
            </ul>
            {approved ? <span className="text-xs font-medium">אושר בבדיקה אנושית</span>
              : canReview &&
                <Button disabled={!current || work !== null} onClick={() => void approve(item.candidateId)}>אישור המלצה לתרגיל</Button>}
          </li>;
        })}
      </ol></section>}
      {briefing.coverage && <>
        <CandidateList title="מועמדים כשירים שלא נבחרו" items={briefing.coverage.notSelected} />
        <CandidateList title="מועמדים ללא ראיות כשירות" items={briefing.coverage.withoutEvidence} />
      </>}
      {briefing.missingInformation.length > 0 && <section>
        <h3 className="font-semibold">מידע חסר לאימות</h3>
        <ul className="mt-1 list-disc space-y-1 ps-5">
          {briefing.missingInformation.map((item) => <li key={item}>{item}</li>)}
        </ul>
      </section>}
    </div>}
  </Panel>;
}

function CandidateList({ title, items }: { title: string; items: ExerciseCandidateSummary[] }) {
  if (!items.length) return null;
  return <section>
    <h3 className="font-semibold">{title}</h3>
    <ul className="list-disc ps-5">{items.map((item) => <li key={item.candidateId}>{item.actionHe}</li>)}</ul>
  </section>;
}

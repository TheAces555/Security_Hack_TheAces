import { useMemo, useState, type FormEvent } from "react";
import {
  PRIORITIES,
  PRIORITY_HE,
  RESOURCE_TYPE_HE,
  SERVICE_STATUSES,
  SERVICE_STATUS_HE,
  TASK_STATUSES,
  TASK_STATUS_HE,
  TIMELINE_KIND_HE,
  type Incident,
  type Priority,
  type ResourceSuggestion,
  type ServiceStatus,
  type SourceChannel,
  type Task,
  type TaskStatus,
} from "@ccc/shared";
import { useCityStore } from "../../app/store.ts";
import { Button, EmptyState, Panel, ServiceStatusMark } from "../../app/ui.tsx";
import { Num, formatDateTime, formatNumber, formatTime } from "../../lib/format.tsx";
import { handlingApi, run } from "./actions.ts";
import { field } from "./styles.ts";

const SOURCE_HE: Record<SourceChannel, string> = {
  PORTAL: "פורטל גופים חיצוניים",
  API: "ממשק גוף חיצוני",
  SIMULATOR: "סימולטור תרחיש",
  MANUAL: "הזנה ידנית בעירייה",
};

const PRIORITY_TONE: Record<Priority, string> = {
  CRITICAL: "text-risk-critical font-semibold",
  HIGH: "text-risk-high font-medium",
  MEDIUM: "text-ink-2",
  LOW: "text-ink-3",
};

// ---------------------------------------------------------------------------
// 2. Service impact
// ---------------------------------------------------------------------------

export function ServiceImpactPanel({ incident }: { incident: Incident }) {
  const serviceNodes = useCityStore((s) => s.serviceNodes);
  const affected = serviceNodes.filter((n) => incident.affected_service_keys.includes(n.key));
  const nameOf = (key: string) => serviceNodes.find((n) => n.key === key)?.name_he ?? key;
  const predictions = [...incident.predicted_impacts].sort((a, b) => a.in_minutes - b.in_minutes);

  return (
    <Panel title="השפעה על שירותי העיר">
      {affected.length === 0 ? (
        <EmptyState>לא שויכו שירותים לאירוע</EmptyState>
      ) : (
        <ul>
          {affected.map((n) => {
            const dependents = serviceNodes.filter((d) => d.depends_on.includes(n.key));
            return (
              <li key={n.id} className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-3 last:border-b-0">
                <div className="min-w-0">
                  <p className="font-medium text-ink">{n.name_he}</p>
                  <p className="mt-0.5 flex flex-wrap gap-x-4 text-xs text-ink-3">
                    {n.population_served > 0 && (
                      <span>
                        משרת <Num>{formatNumber(n.population_served)}</Num> תושבים
                      </span>
                    )}
                    {n.backup_type && (
                      <span>
                        גיבוי: {n.backup_type}
                        {n.backup_minutes_remaining != null && (
                          <>
                            {" "}
                            · נותרו <Num>{n.backup_minutes_remaining}</Num> דק׳
                          </>
                        )}
                      </span>
                    )}
                  </p>
                  {dependents.length > 0 && <p className="mt-0.5 text-xs text-ink-2">תלויים בו: {dependents.map((d) => d.name_he).join(", ")}</p>}
                  {n.depends_on.length > 0 && <p className="mt-0.5 text-xs text-ink-3">תלוי ב: {n.depends_on.map(nameOf).join(", ")}</p>}
                </div>
                <label className="flex items-center gap-2">
                  <ServiceStatusMark status={n.status} label={false} />
                  <span className="sr-only">סטטוס {n.name_he}</span>
                  <select
                    className={field}
                    value={n.status}
                    onChange={(e) => {
                      const s = e.target.value as ServiceStatus;
                      void run(() => handlingApi.setServiceStatus(n.key, s, incident.id), `${n.name_he}: ${SERVICE_STATUS_HE[s]}`);
                    }}
                  >
                    {SERVICE_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {SERVICE_STATUS_HE[s]}
                      </option>
                    ))}
                  </select>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {predictions.length > 0 && (
        <div className="border-t border-line px-4 py-3">
          <h3 className="text-xs font-semibold text-ink-2">מה צפוי לקרות</h3>
          <ul className="mt-1.5 flex flex-col gap-1 text-sm">
            {predictions.map((p, i) => (
              <li key={i} className="text-ink">
                בעוד <Num>{p.in_minutes}</Num> דק׳: {p.text_he}{" "}
                <span className="text-xs text-ink-3">
                  (סבירות <Num>{`${Math.round(p.likelihood * 100)}%`}</Num>, הערכה בלבד)
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// 3. Tasks
// ---------------------------------------------------------------------------

const PRIORITY_RANK: Record<Priority, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

export function TasksPanel({ incident }: { incident: Incident }) {
  const allTasks = useCityStore((s) => s.tasks);
  const tasks = useMemo(
    () =>
      allTasks
        .filter((t) => t.incident_id === incident.id)
        .sort((a, b) => Number(a.status === "DONE") - Number(b.status === "DONE") || PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]),
    [allTasks, incident.id],
  );
  const done = tasks.filter((t) => t.status === "DONE").length;

  return (
    <Panel
      title={
        <>
          משימות{" "}
          <span className="text-xs font-normal text-ink-3">
            <Num>{done}</Num>/<Num>{tasks.length}</Num> הושלמו
          </span>
        </>
      }
    >
      {tasks.length === 0 ? (
        <EmptyState>אין עדיין משימות לאירוע</EmptyState>
      ) : (
        <ul>
          {tasks.map((t) => (
            <TaskRow key={t.id} task={t} />
          ))}
        </ul>
      )}
      <NewTaskForm incidentId={incident.id} />
    </Panel>
  );
}

function TaskRow({ task }: { task: Task }) {
  const resources = useCityStore((s) => s.resources);
  const [suggestions, setSuggestions] = useState<ResourceSuggestion[] | null>(null);
  const done = task.status === "DONE";

  const loadSuggestions = async () => {
    try {
      setSuggestions(await handlingApi.suggest(task.id));
    } catch {
      setSuggestions([]);
    }
  };

  return (
    <li className="border-b border-line px-4 py-3 last:border-b-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className={`min-w-0 flex-1 basis-40 [overflow-wrap:anywhere] ${done ? "text-ink-3 line-through" : "font-medium text-ink"}`}>{task.title_he}</span>
        <span className={`text-xs ${PRIORITY_TONE[task.priority]}`}>{PRIORITY_HE[task.priority]}</span>
        {task.due_at && (
          <span className="text-xs text-ink-3">
            עד <bdi>{formatTime(task.due_at)}</bdi>
          </span>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor={`st-${task.id}`}>
          סטטוס המשימה
        </label>
        <select
          id={`st-${task.id}`}
          className={field}
          value={task.status}
          onChange={(e) => void run(() => handlingApi.setTaskStatus(task.id, e.target.value as TaskStatus))}
        >
          {TASK_STATUSES.map((s) => (
            <option key={s} value={s}>
              {TASK_STATUS_HE[s]}
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor={`as-${task.id}`}>
          משאב משובץ
        </label>
        <select
          id={`as-${task.id}`}
          className={`${field} min-w-0 flex-1 sm:min-w-40 sm:flex-none`}
          value={task.assigned_resource_id ?? ""}
          onChange={(e) => void run(() => handlingApi.assignTask(task.id, e.target.value || null), "השיבוץ עודכן")}
        >
          <option value="">לא שובץ</option>
          {resources.map((r) => (
            <option key={r.id} value={r.id} disabled={!r.available && r.id !== task.assigned_resource_id}>
              {r.name_he} · {RESOURCE_TYPE_HE[r.type]}
              {r.available ? "" : " (לא זמין)"}
            </option>
          ))}
        </select>
        {!done && (
          <Button variant="quiet" className="h-9 px-2 text-xs" onClick={() => void (suggestions ? setSuggestions(null) : loadSuggestions())} aria-expanded={!!suggestions}>
            {suggestions ? "הסתרת הצעות" : "הצעת משאב"}
          </Button>
        )}
      </div>
      {suggestions && (
        <ul className="mt-2 flex flex-col gap-1 rounded-md bg-sunken/60 p-2 text-sm" aria-label="משאבים מוצעים">
          {suggestions.length === 0 && <li className="text-xs text-ink-3">אין משאבים זמינים</li>}
          {suggestions.slice(0, 3).map((s) => (
            <li key={s.resourceId} className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-ink">{s.nameHe}</span>
              <span className="text-xs text-ink-3">{s.reasonHe}</span>
              <Button
                variant="secondary"
                className="ms-auto h-7 px-2 text-xs"
                onClick={() => void run(() => handlingApi.assignTask(task.id, s.resourceId), `שובץ: ${s.nameHe}`).then((ok) => ok && setSuggestions(null))}
              >
                שיבוץ
              </Button>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function NewTaskForm({ incidentId }: { incidentId: string }) {
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<Priority>("HIGH");
  const [due, setDue] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    const dueAt = due ? new Date(due).toISOString() : undefined;
    const ok = await run(() => handlingApi.addTask({ incidentId, titleHe: title.trim(), priority, dueAt }), "המשימה נוספה");
    setBusy(false);
    if (ok) {
      setTitle("");
      setDue("");
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-2 border-t border-line px-4 py-3">
      <label className="flex w-full flex-col gap-1 text-xs text-ink-3 sm:w-auto sm:min-w-48 sm:flex-1">
        משימה חדשה
        <input className={field} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="לדוגמה: ניתוק רשת המוקד מהרשת העירונית" />
      </label>
      <label className="flex flex-col gap-1 text-xs text-ink-3">
        עדיפות
        <select className={field} value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {PRIORITY_HE[p]}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-ink-3">
        יעד (לא חובה)
        <input type="datetime-local" dir="ltr" className={`${field} min-w-0`} value={due} onChange={(e) => setDue(e.target.value)} />
      </label>
      <Button type="submit" variant="primary" disabled={busy || !title.trim()}>
        הוספה
      </Button>
    </form>
  );
}

// ---------------------------------------------------------------------------
// 4. Reports and contradictions
// ---------------------------------------------------------------------------

export function ReportsPanel({ incident }: { incident: Incident }) {
  const { reports, contradictions } = useCityStore();
  const own = reports.filter((r) => r.incident_id === incident.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const conflicts = contradictions.filter((c) => c.incident_id === incident.id).sort((a, b) => Number(a.resolved) - Number(b.resolved));
  const titleOf = (id: string) => own.find((r) => r.id === id)?.title_he ?? "דיווח";

  return (
    <Panel title="דיווחים וסתירות">
      {conflicts.length > 0 && (
        <ul className="border-b border-line">
          {conflicts.map((c) => (
            <ContradictionRow key={c.id} id={c.id} text={c.description_he} between={`${titleOf(c.report_a)} ↔ ${titleOf(c.report_b)}`} resolved={c.resolved} note={c.resolution_note} />
          ))}
        </ul>
      )}
      {own.length === 0 ? (
        <EmptyState>אין דיווחים מקושרים</EmptyState>
      ) : (
        <ul>
          {own.map((r) => (
            <li key={r.id} className="border-b border-line px-4 py-3 last:border-b-0">
              <p className="font-medium text-ink [overflow-wrap:anywhere]">{r.title_he}</p>
              <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-ink-3">
                <span>{SOURCE_HE[r.source_channel]}</span>
                <span>
                  התרחש <bdi>{formatDateTime(r.occurred_at)}</bdi>
                </span>
                <span>
                  אמינות <Num>{`${Math.round(r.confidence * 100)}%`}</Num>
                </span>
              </p>
              {/* Untrusted external text: plain text only. */}
              {r.description_he && <p className="mt-1 text-sm text-ink-2 [overflow-wrap:anywhere]">{r.description_he}</p>}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function ContradictionRow({ id, text, between, resolved, note }: { id: string; text: string; between: string; resolved: boolean; note: string | null }) {
  const [draft, setDraft] = useState("");
  return (
    <li className={`px-4 py-3 ${resolved ? "" : "bg-sky-wash/60"}`}>
      <p className={`text-sm ${resolved ? "text-ink-3" : "font-medium text-ink"}`}>
        <span className="text-xs">{resolved ? "סתירה שהוכרעה" : "סתירה בין דיווחים"}: </span>
        {text}
      </p>
      <p className="mt-0.5 text-xs text-ink-3">{between}</p>
      {resolved ? (
        note && <p className="mt-1 text-xs text-ink-2">הכרעה: {note}</p>
      ) : (
        <form
          className="mt-2 flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (draft.trim()) void run(() => handlingApi.resolveContradiction(id, draft.trim()), "הסתירה הוכרעה");
          }}
        >
          <label className="sr-only" htmlFor={`cr-${id}`}>
            הכרעה
          </label>
          <input id={`cr-${id}`} className={`${field} min-w-0 flex-1 basis-40`} value={draft} maxLength={1000} onChange={(e) => setDraft(e.target.value)} placeholder="מה נמצא באימות?" />
          <Button type="submit" disabled={!draft.trim()}>
            הכרעה
          </Button>
        </form>
      )}
    </li>
  );
}

// ---------------------------------------------------------------------------
// 5. Timeline and notes
// ---------------------------------------------------------------------------

export function TimelinePanel({ incident }: { incident: Incident }) {
  const timeline = useCityStore((s) => s.timeline);
  const entries = useMemo(() => timeline.filter((t) => t.incident_id === incident.id).sort((a, b) => b.ts.localeCompare(a.ts)), [timeline, incident.id]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    setBusy(true);
    const ok = await run(() => handlingApi.addNote(incident.id, note.trim()));
    setBusy(false);
    if (ok) setNote("");
  };

  return (
    <Panel title="יומן האירוע">
      <form onSubmit={submit} className="flex gap-2 border-b border-line px-4 py-3">
        <label className="sr-only" htmlFor="tl-note">
          הערה חדשה
        </label>
        <input id="tl-note" className={`${field} min-w-0 flex-1`} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder="הוספת הערה ליומן" />
        <Button type="submit" disabled={busy || !note.trim()}>
          הוספה
        </Button>
      </form>
      {entries.length === 0 ? (
        <EmptyState>היומן ריק</EmptyState>
      ) : (
        <ol className="max-h-[28rem] overflow-y-auto">
          {entries.map((t) => (
            <li key={t.id} className="flex gap-3 border-b border-line px-4 py-2.5 last:border-b-0">
              <bdi className="w-12 shrink-0 text-xs text-ink-3 tabular-nums">{formatTime(t.ts)}</bdi>
              <div className="min-w-0">
                <span className="text-xs text-ink-3">{TIMELINE_KIND_HE[t.kind]} · </span>
                <span className="text-sm text-ink [overflow-wrap:anywhere]">{t.text_he}</span>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

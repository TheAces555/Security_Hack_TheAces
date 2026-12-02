import clsx from "clsx";
import { Building2, Check, Clock, Cpu, Landmark, Plug, Sparkles, TriangleAlert, type LucideIcon } from "lucide-react";
import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  PRIORITIES,
  PRIORITY_HE,
  REPORTED_EVENT_STATUS_HE,
  REPORTED_SEVERITY_HE,
  REPORTED_SOURCE_HE,
  REPORTED_VERIFICATION_LEVEL_HE,
  REPORT_EVENT_TYPE_HE,
  REPORT_IMPACT_UNIT_HE,
  RESOURCE_TYPES,
  RESOURCE_TYPE_HE,
  SERVICE_STATUSES,
  SERVICE_STATUS_HE,
  TASK_STATUSES,
  TASK_STATUS_HE,
  TIMELINE_KIND_HE,
  type Incident,
  type Priority,
  type ResourceSuggestion,
  type ResourceType,
  type ServiceStatus,
  type SourceChannel,
  type Task,
  type TaskStatus,
  type TimelineKind,
} from "@ccc/shared";
import { useCityStore } from "../../app/store.ts";
import { Button, ServiceStatusMark } from "../../app/ui.tsx";
import { Num, formatDateTime, formatTime } from "../../lib/format.tsx";
import { handlingApi, run } from "./actions.ts";
import { SERVICE_EDGE, SURFACE, field, fieldSm } from "./styles.ts";

const SOURCE: Record<SourceChannel, { label: string; icon: LucideIcon }> = {
  PORTAL: { label: "גוף חיצוני, דרך הפורטל", icon: Building2 },
  API: { label: "גוף חיצוני, דרך הממשק", icon: Plug },
  SIMULATOR: { label: "סימולטור תרחיש", icon: Cpu },
  MANUAL: { label: "הוזן בעירייה", icon: Landmark },
};

const PRIORITY_CHIP: Record<Priority, string> = {
  CRITICAL: "bg-risk-critical/10 text-risk-critical",
  HIGH: "bg-risk-high/10 text-risk-high",
  MEDIUM: "bg-sunken text-ink-2",
  LOW: "bg-sunken text-ink-3",
};

function Empty({ children }: { children: ReactNode }) {
  return <p className="px-5 py-10 text-center text-sm text-ink-3">{children}</p>;
}

function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
      <h2 className="text-base font-semibold text-ink">{children}</h2>
      {aside}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Impact: affected services and what is expected next
// ---------------------------------------------------------------------------

export function ServiceImpactPanel({ incident }: { incident: Incident }) {
  const serviceNodes = useCityStore((s) => s.serviceNodes);
  const affected = serviceNodes.filter((n) => incident.affected_service_keys.includes(n.key));
  const nameOf = (key: string) => serviceNodes.find((n) => n.key === key)?.name_he ?? key;
  const predictions = [...incident.predicted_impacts].sort((a, b) => a.in_minutes - b.in_minutes);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <section>
        <SectionTitle>שירותים שנפגעו</SectionTitle>
        {affected.length === 0 ? (
          <div className={SURFACE}>
            <Empty>לא שויכו שירותים לאירוע</Empty>
          </div>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {affected.map((n) => {
              const dependents = serviceNodes.filter((d) => d.depends_on.includes(n.key));
              return (
                <li key={n.id} className={clsx(SURFACE, "flex flex-col gap-3 border-s-4 p-4", SERVICE_EDGE[n.status])}>
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-ink [overflow-wrap:anywhere]">{n.name_he}</p>
                    <ServiceStatusMark status={n.status} />
                  </div>
                  {(dependents.length > 0 || n.depends_on.length > 0) && (
                    <dl className="flex flex-col gap-1 text-xs">
                      {dependents.length > 0 && (
                        <div>
                          <dt className="inline text-ink-3">משפיע על </dt>
                          <dd className="inline text-ink-2">{dependents.map((d) => d.name_he).join(", ")}</dd>
                        </div>
                      )}
                      {n.depends_on.length > 0 && (
                        <div>
                          <dt className="inline text-ink-3">תלוי ב</dt>
                          <dd className="inline text-ink-2">{n.depends_on.map(nameOf).join(", ")}</dd>
                        </div>
                      )}
                    </dl>
                  )}
                  <label className="mt-auto flex items-center gap-2 text-xs text-ink-3">
                    עדכון מצב
                    <select
                      className={clsx(fieldSm, "flex-1")}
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
      </section>

      <section>
        <SectionTitle aside={<span className="text-xs text-ink-3">הערכה בלבד</span>}>מה צפוי בהמשך</SectionTitle>
        <div className={SURFACE}>
          {predictions.length === 0 ? (
            <Empty>אין עדיין תחזית לאירוע</Empty>
          ) : (
            <ol className="relative flex flex-col gap-4 p-5">
              {predictions.map((p, i) => {
                const pct = Math.round(p.likelihood * 100);
                return (
                  <li key={i} className="flex gap-3">
                    <span className="flex h-7 shrink-0 items-center gap-1 rounded-full bg-sky-wash px-2.5 text-xs font-semibold text-sky-ink">
                      <Clock aria-hidden className="size-3.5" />
                      <bdi>+{p.in_minutes}</bdi> דק׳
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-ink">{p.text_he}</p>
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="h-1.5 w-20 overflow-hidden rounded-full bg-sunken" aria-hidden>
                          <div className="h-full rounded-full bg-sky-ink" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="text-xs text-ink-3">
                          סבירות <Num>{`${pct}%`}</Num>
                        </span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tasks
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
  const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
  const occupied = useMemo(() => {
    const counts = new Map<string, number>();
    for (const task of allTasks) if (task.status !== "DONE" && task.assigned_resource_id) {
      counts.set(task.assigned_resource_id, (counts.get(task.assigned_resource_id) ?? 0) + 1);
    }
    return counts;
  }, [allTasks]);

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-4">
        <h2 className="text-base font-semibold text-ink">משימות</h2>
        {tasks.length > 0 && (
          <div className="flex min-w-48 flex-1 items-center gap-3 sm:max-w-xs">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-sunken" role="progressbar" aria-label="התקדמות המשימות" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
              <div className="h-full rounded-full bg-green-ink transition-[width] duration-500" style={{ width: `${pct}%` }} />
            </div>
            <span className="shrink-0 text-xs text-ink-2">
              <Num>{done}</Num> מתוך <Num>{tasks.length}</Num> הושלמו
            </span>
          </div>
        )}
      </div>

      <NewTaskForm incidentId={incident.id} />

      <div className={SURFACE}>
        {tasks.length === 0 ? (
          <Empty>אין עדיין משימות. הוסיפו את הצעד הראשון בטיפול למעלה.</Empty>
        ) : (
          <ul className="divide-y divide-line">
            {tasks.map((t) => (
              <TaskRow key={t.id} task={t} occupied={occupied} incidentOpen={incident.status !== "RESOLVED"} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function TaskRow({ task, occupied, incidentOpen }: { task: Task; occupied: ReadonlyMap<string, number>; incidentOpen: boolean }) {
  const resources = useCityStore((s) => s.resources);
  const [suggestions, setSuggestions] = useState<ResourceSuggestion[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [requirements, setRequirements] = useState<ResourceType[] | null>(null);
  const [saving, setSaving] = useState(false);
  const done = task.status === "DONE";

  const loadSuggestions = async () => {
    await run(async () => setSuggestions(await handlingApi.suggest(task.id)));
  };

  const saveRequirements = async () => {
    setSaving(true);
    if (await run(() => handlingApi.setTaskRequirements(task.id, requirements), "דרישת המשאב עודכנה")) {
      setEditing(false);
      setSuggestions(null);
    }
    setSaving(false);
  };

  return (
    <li className="flex gap-3 px-4 py-4 sm:px-5">
      <button
        type="button"
        onClick={() => void run(() => handlingApi.setTaskStatus(task.id, done ? "OPEN" : "DONE"), done ? "המשימה נפתחה מחדש" : "המשימה הושלמה")}
        aria-label={done ? `פתיחה מחדש: ${task.title_he}` : `סימון כהושלמה: ${task.title_he}`}
        className={clsx(
          "mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border-2 transition-colors",
          done ? "border-green-ink bg-green-ink text-white" : "border-line-strong hover:border-green-ink hover:bg-green-wash",
        )}
      >
        {done && <Check aria-hidden className="size-3.5" strokeWidth={3} />}
      </button>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className={clsx("min-w-0 [overflow-wrap:anywhere]", done ? "text-ink-3 line-through" : "font-medium text-ink")}>{task.title_he}</span>
          <span className={clsx("rounded-full px-2 py-0.5 text-[11px] font-semibold", PRIORITY_CHIP[task.priority])}>{PRIORITY_HE[task.priority]}</span>
          {task.due_at && (
            <span className="inline-flex items-center gap-1 text-xs text-ink-3">
              <Clock aria-hidden className="size-3" />
              עד <bdi>{formatTime(task.due_at)}</bdi>
            </span>
          )}
        </div>

        {!done && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor={`st-${task.id}`}>
              מצב המשימה
            </label>
            <select id={`st-${task.id}`} className={fieldSm} value={task.status} onChange={(e) => void run(() => handlingApi.setTaskStatus(task.id, e.target.value as TaskStatus))}>
              {TASK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {TASK_STATUS_HE[s]}
                </option>
              ))}
            </select>
            <label className="sr-only" htmlFor={`as-${task.id}`}>
              צוות משובץ
            </label>
            <select
              id={`as-${task.id}`}
              className={clsx(fieldSm, "min-w-0 flex-1 sm:max-w-64")}
              value={task.assigned_resource_id ?? ""}
              onChange={(e) => void run(() => handlingApi.assignTask(task.id, e.target.value || null), "השיבוץ עודכן")}
            >
              <option value="">לא שובץ צוות</option>
              {resources.filter((r) => r.id === task.assigned_resource_id || (incidentOpen && r.available === true && r.assignment_capacity !== null
                && task.required_resource_types?.includes(r.type) && (occupied.get(r.id) ?? 0) < r.assignment_capacity)).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name_he} ({RESOURCE_TYPE_HE[r.type]})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void (suggestions ? setSuggestions(null) : loadSuggestions())}
              disabled={!incidentOpen || !!task.assigned_resource_id || !task.required_resource_types?.length}
              aria-expanded={!!suggestions}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-green-ink hover:bg-green-wash disabled:opacity-50"
            >
              <Sparkles aria-hidden className="size-3.5" />
              {suggestions ? "הסתרת ההצעה" : "הצעת משאב"}
            </button>
            <Button variant="quiet" className="h-8 text-xs" onClick={() => {
              if (!editing) setRequirements(task.required_resource_types ?? null);
              setEditing(!editing);
            }}>תיעוד דרישת משאב</Button>
          </div>
        )}

        {!done && <p className="mt-1 text-xs text-ink-3">{task.required_resource_types == null ? "דרישת המשאב אינה ידועה"
          : task.required_resource_types.length ? task.required_resource_types.map((t) => RESOURCE_TYPE_HE[t]).join(" או ") : "המשימה אינה דורשת משאב"}</p>}
        {!done && editing && <div className="mt-2 space-y-2 rounded-lg bg-sunken px-3 py-2">
          <RequirementFields value={requirements} onChange={setRequirements} />
          <Button variant="secondary" className="h-8 text-xs" disabled={saving} onClick={() => void saveRequirements()}>שמירת הדרישה</Button>
        </div>}

        {suggestions && !done && incidentOpen && !task.assigned_resource_id && (
          <ul className="mt-3 flex flex-col gap-1.5" aria-label="צוותים מוצעים">
            {suggestions.length === 0 && <li className="text-xs text-ink-3">אין הצעה למשימה בתוכנית העירונית. הפרטים במסך הערכת מצב.</li>}
            {suggestions.slice(0, 3).map((s) => (
              <li key={s.resourceId} className="flex flex-wrap items-center gap-2 rounded-xl bg-green-wash/60 px-3 py-2">
                <span className="text-sm font-medium text-ink">{s.nameHe}</span>
                <span className="text-xs text-ink-2">{s.reasonHe}</span>
                <Button
                  variant="secondary"
                  className="ms-auto h-7 rounded-lg px-2.5 text-xs"
                  onClick={() => void run(() => handlingApi.assignTask(task.id, s.resourceId, true), `שובץ: ${s.nameHe}`).then(() => setSuggestions(null))}
                >
                  אישור שיבוץ
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}

function RequirementFields({ value, onChange }: { value: ResourceType[] | null; onChange: (value: ResourceType[] | null) => void }) {
  return <fieldset>
    <legend className="text-xs font-medium text-ink">סוגי משאב שמתאימים למשימה</legend>
    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-2">
      {RESOURCE_TYPES.map((type) => <label className="inline-flex items-center gap-1.5" key={type}>
        <input type="checkbox" checked={value?.includes(type) ?? false} onChange={(e) => {
          const chosen = e.target.checked ? [...(value ?? []), type] : (value ?? []).filter((item) => item !== type);
          onChange(chosen.length ? chosen : null);
        }} /> {RESOURCE_TYPE_HE[type]}
      </label>)}
      <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={value?.length === 0}
        onChange={(e) => onChange(e.target.checked ? [] : null)} /> לא נדרש משאב</label>
    </div>
  </fieldset>;
}

function NewTaskForm({ incidentId }: { incidentId: string }) {
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<Priority>("HIGH");
  const [due, setDue] = useState("");
  const [busy, setBusy] = useState(false);
  const [requirements, setRequirements] = useState<ResourceType[] | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    const dueAt = due ? new Date(due).toISOString() : undefined;
    const ok = await run(() => handlingApi.addTask({ incidentId, titleHe: title.trim(), priority, dueAt, requiredResourceTypes: requirements }), "המשימה נוספה");
    setBusy(false);
    if (ok) {
      setTitle("");
      setDue("");
      setRequirements(null);
    }
  };

  return (
    <form onSubmit={submit} className={clsx(SURFACE, "flex flex-wrap items-center gap-2 p-2 ps-4")}>
      <label className="sr-only" htmlFor="new-task">
        משימה חדשה
      </label>
      <input
        id="new-task"
        className="h-9 min-w-0 flex-1 basis-56 bg-transparent text-sm text-ink placeholder:text-ink-3 focus:outline-none"
        value={title}
        maxLength={200}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="משימה חדשה, למשל: ניתוק רשת המוקד מהרשת העירונית"
      />
      <label className="sr-only" htmlFor="new-task-priority">
        עדיפות
      </label>
      <select id="new-task-priority" className={field} value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
        {PRIORITIES.map((p) => (
          <option key={p} value={p}>
            עדיפות {PRIORITY_HE[p]}
          </option>
        ))}
      </select>
      <label className="sr-only" htmlFor="new-task-due">
        יעד (לא חובה)
      </label>
      <input id="new-task-due" type="datetime-local" dir="ltr" title="יעד (לא חובה)" className={clsx(field, "min-w-0")} value={due} onChange={(e) => setDue(e.target.value)} />
      <Button type="submit" variant="primary" className="rounded-lg" disabled={busy || !title.trim()}>
        הוספת משימה
      </Button>
      <details className="basis-full border-t border-line py-2 text-xs text-ink-2">
        <summary className="cursor-pointer font-medium">דרישת משאב למשימה</summary>
        <div className="mt-1.5"><RequirementFields value={requirements} onChange={setRequirements} /></div>
      </details>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Reports and contradictions
// ---------------------------------------------------------------------------

export function ReportsPanel({ incident }: { incident: Incident }) {
  const { reports, contradictions } = useCityStore();
  const own = reports.filter((r) => r.incident_id === incident.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const conflicts = contradictions.filter((c) => c.incident_id === incident.id).sort((a, b) => Number(a.resolved) - Number(b.resolved));
  const titleOf = (id: string) => own.find((r) => r.id === id)?.title_he ?? "דיווח";

  return (
    <div className="flex flex-col gap-6">
      {conflicts.length > 0 && (
        <section>
          <SectionTitle>סתירות בין דיווחים</SectionTitle>
          <ul className="flex flex-col gap-3">
            {conflicts.map((c) => (
              <ContradictionRow key={c.id} id={c.id} text={c.description_he} a={titleOf(c.report_a)} b={titleOf(c.report_b)} resolved={c.resolved} note={c.resolution_note} />
            ))}
          </ul>
        </section>
      )}

      <section>
        <SectionTitle>דיווחים שהתקבלו</SectionTitle>
        <div className={SURFACE}>
          {own.length === 0 ? (
            <Empty>אין דיווחים מקושרים לאירוע</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {own.map((r) => {
                const src = SOURCE[r.source_channel];
                const Icon = src.icon;
                const conf = Math.round(r.confidence * 100);
                return (
                  <li key={r.id} className="flex gap-3 px-4 py-4 sm:px-5">
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-sunken text-ink-2" title={src.label}>
                      <Icon aria-hidden className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                        <p className="font-medium text-ink [overflow-wrap:anywhere]">{r.title_he}</p>
                        <span className="text-xs text-ink-3">{r.occurred_at ? <>התחלה <Num>{formatDateTime(r.occurred_at)}</Num></> : "מועד התחלה לא ידוע"}</span>
                      </div>
                      {/* Untrusted external text: plain text only. */}
                      {r.description_he && <p className="mt-1 text-sm leading-relaxed text-ink-2 [overflow-wrap:anywhere]">{r.description_he}</p>}
                      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-3">
                        <span>{src.label}</span>
                        {r.event_type && (
                          <>
                            <span>{REPORT_EVENT_TYPE_HE[r.event_type]}{r.attack_type && ` · ${r.attack_type}`}</span>
                            <span>סטטוס מדווח · {r.reported_status ? REPORTED_EVENT_STATUS_HE[r.reported_status] : "לא ידוע"}</span>
                            <span>מקור מדווח · {r.reported_source ? REPORTED_SOURCE_HE[r.reported_source] : "לא ידוע"}</span>
                            <span>רמת אימות מדווחת · {r.verification_level ? REPORTED_VERIFICATION_LEVEL_HE[r.verification_level] : "לא ידועה"}</span>
                            <span>חומרה מדווחת · {r.reported_severity != null ? REPORTED_SEVERITY_HE[r.reported_severity] : "לא ידועה"}</span>
                            {(r.impact_value != null || r.impact_unit) && (
                              <span>
                                היקף הפגיעה · {r.impact_value != null ? <Num>{r.impact_value}</Num> : "כמות לא ידועה"}
                                {' '}{r.impact_unit ? REPORT_IMPACT_UNIT_HE[r.impact_unit] : "יחידה לא ידועה"}
                              </span>
                            )}
                          </>
                        )}
                        {r.observed_at && <span>מועד תצפית · <Num>{formatDateTime(r.observed_at)}</Num></span>}
                        {r.impact_basis && <span className="[overflow-wrap:anywhere]">בסיס ההשוואה · {r.impact_basis}</span>}
                        <span className="inline-flex items-center gap-1.5">
                          משקל מקור
                          <span className="h-1.5 w-12 overflow-hidden rounded-full bg-sunken" aria-hidden>
                            <span className="block h-full rounded-full bg-ink-3" style={{ width: `${conf}%` }} />
                          </span>
                          <Num>{`${conf}%`}</Num>
                        </span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

function ContradictionRow({ id, text, a, b, resolved, note }: { id: string; text: string; a: string; b: string; resolved: boolean; note: string | null }) {
  const [draft, setDraft] = useState("");
  return (
    <li className={clsx("rounded-2xl border p-4", resolved ? "border-line bg-surface" : "border-status-degraded/30 bg-status-degraded/[0.07]")}>
      <div className="flex gap-3">
        <span className={clsx("grid size-8 shrink-0 place-items-center rounded-full", resolved ? "bg-green-wash text-green-ink" : "bg-status-degraded/15 text-status-degraded")}>
          {resolved ? <Check aria-hidden className="size-4" /> : <TriangleAlert aria-hidden className="size-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className={clsx("text-sm", resolved ? "text-ink-2" : "font-medium text-ink")}>{text}</p>
          <p className="mt-1 text-xs text-ink-3">
            בין <span className="text-ink-2">{a}</span> לבין <span className="text-ink-2">{b}</span>
          </p>
          {resolved ? (
            note && <p className="mt-2 text-xs text-green-ink">הוכרע: {note}</p>
          ) : (
            <form
              className="mt-3 flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (draft.trim()) void run(() => handlingApi.resolveContradiction(id, draft.trim()), "הסתירה הוכרעה");
              }}
            >
              <label className="sr-only" htmlFor={`cr-${id}`}>
                הכרעה
              </label>
              <input id={`cr-${id}`} className={clsx(field, "min-w-0 flex-1 basis-48")} value={draft} maxLength={1000} onChange={(e) => setDraft(e.target.value)} placeholder="מה נמצא באימות?" />
              <Button type="submit" className="rounded-lg" disabled={!draft.trim()}>
                הכרעה
              </Button>
            </form>
          )}
        </div>
      </div>
    </li>
  );
}

// ---------------------------------------------------------------------------
// Log: timeline and notes
// ---------------------------------------------------------------------------

const KIND_DOT: Record<TimelineKind, string> = {
  REPORT: "bg-brown",
  INCIDENT: "bg-risk-medium",
  ALERT: "bg-risk-high",
  DECISION: "bg-sky-ink",
  TASK: "bg-green-ink",
  RECOVERY: "bg-status-ok",
  NOTE: "bg-ink-3",
};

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
    <section className="flex flex-col gap-4">
      <h2 className="text-base font-semibold text-ink">יומן האירוע</h2>
      <form onSubmit={submit} className={clsx(SURFACE, "flex items-center gap-2 p-2 ps-4")}>
        <label className="sr-only" htmlFor="tl-note">
          הערה חדשה ליומן
        </label>
        <input
          id="tl-note"
          className="h-9 min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-ink-3 focus:outline-none"
          value={note}
          maxLength={1000}
          onChange={(e) => setNote(e.target.value)}
          placeholder="הוספת הערה ליומן"
        />
        <Button type="submit" variant="primary" className="rounded-lg" disabled={busy || !note.trim()}>
          הוספה
        </Button>
      </form>

      <div className={clsx(SURFACE, "p-5")}>
        {entries.length === 0 ? (
          <Empty>היומן ריק. כל פעולה באירוע תירשם כאן.</Empty>
        ) : (
          <ol className="relative">
            {/* the spine */}
            <span aria-hidden className="absolute inset-y-2 start-[3.75rem] w-px bg-line" />
            {entries.map((t) => (
              <li key={t.id} className="relative flex gap-4 pb-5 last:pb-0">
                <bdi className="w-11 shrink-0 pt-0.5 text-end text-xs tabular-nums text-ink-3">{formatTime(t.ts)}</bdi>
                <span aria-hidden className={clsx("relative z-10 mt-1.5 size-2.5 shrink-0 rounded-full ring-4 ring-surface", KIND_DOT[t.kind])} />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-ink-3">{TIMELINE_KIND_HE[t.kind]}</p>
                  <p className="mt-0.5 text-sm text-ink [overflow-wrap:anywhere]">{t.text_he}</p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}

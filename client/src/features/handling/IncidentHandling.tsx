import clsx from "clsx";
import { ArrowRight, CircleAlert, CircleCheck } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { reportCategory, type Incident, type IncidentDetailsResponse } from "@ccc/shared";
import { useAuth } from "../../app/auth.ts";
import { useCityStore } from "../../app/store.ts";
import { Button } from "../../app/ui.tsx";
import { handlingApi, run } from "./actions.ts";
import { IncidentHero } from "./IncidentHero.tsx";
import { ReportsPanel, ServiceImpactPanel, TasksPanel, TimelinePanel } from "./sections.tsx";

type Tab = "impact" | "tasks" | "reports" | "log";
const TABS: Tab[] = ["impact", "tasks", "reports", "log"];
const TAB_LABEL: Record<Tab, string> = { impact: "מצב והשפעה", tasks: "משימות", reports: "דיווחים", log: "יומן" };

/** Window 2 ("/incident/:id"): everything needed to handle one incident. */
export function IncidentHandling({ incident }: { incident: Incident }) {
  const role = useAuth((s) => s.me?.profile.role);
  const isCommander = role === "city_commander" || role === "admin";
  const { reports, tasks, serviceNodes, contradictions, timeline } = useCityStore();
  const [details, setDetails] = useState<IncidentDetailsResponse | null>(null);
  const [closing, setClosing] = useState(false);
  const [params, setParams] = useSearchParams();
  const tab: Tab = TABS.find((t) => t === params.get("tab")) ?? "impact";

  // Owner name and assignable users come from the server (other profiles are not readable under RLS).
  useEffect(() => {
    let cancelled = false;
    handlingApi.details(incident.id).then((d) => !cancelled && setDetails(d), () => !cancelled && setDetails(null));
    return () => {
      cancelled = true;
    };
  }, [incident.id, incident.owner_user_id]);

  const own = useMemo(() => reports.filter((r) => r.incident_id === incident.id), [reports, incident.id]);
  const startedAt = useMemo(() => own.flatMap((r) => r.occurred_at ? [r.occurred_at] : []).sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null, [own]);
  const category = useMemo(() => {
    const first = [...own].sort((a, b) => a.created_at.localeCompare(b.created_at))[0];
    return reportCategory(first, incident.domains);
  }, [own, incident.domains]);

  const openTasks = tasks.filter((t) => t.incident_id === incident.id && t.status !== "DONE").length;
  const servicesNotOk = serviceNodes.filter((n) => incident.affected_service_keys.includes(n.key) && n.status !== "OK").length;
  const openConflicts = contradictions.filter((c) => c.incident_id === incident.id && !c.resolved).length;
  const logCount = timeline.filter((t) => t.incident_id === incident.id).length;
  const associationReview = incident.correlation_reasons.find((reason) => reason.startsWith("בדיקת שיוך:"));

  const badge: Record<Tab, { n: number; alert?: boolean } | null> = {
    impact: servicesNotOk ? { n: servicesNotOk, alert: true } : null,
    tasks: openTasks ? { n: openTasks } : null,
    reports: own.length ? { n: own.length, alert: openConflicts > 0 } : null,
    log: logCount ? { n: logCount } : null,
  };

  const select = (t: Tab) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (t === "impact") next.delete("tab");
        else next.set("tab", t);
        return next;
      },
      { replace: true },
    );

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5 p-3 sm:p-6">
      <Link to="/incident" className="inline-flex w-fit items-center gap-1.5 rounded-md text-sm text-ink-2 hover:text-ink">
        <ArrowRight aria-hidden className="size-4" />
        כל השירותים המושפעים
      </Link>

      <IncidentHero incident={incident} category={category} startedAt={startedAt} isCommander={isCommander} details={details} onClose={() => setClosing(true)} />
      {associationReview && <p className="rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink-2">{associationReview}</p>}

      {closing && incident.status !== "RESOLVED" && <ClosePanel incident={incident} openTasks={openTasks} servicesNotOk={servicesNotOk} onCancel={() => setClosing(false)} />}

      <div role="tablist" aria-label="חלקי הטיפול באירוע" className="grid grid-cols-4 gap-1 sm:flex sm:w-fit sm:rounded-xl sm:bg-sunken sm:p-1">
        {TABS.map((t) => {
          const active = t === tab;
          const b = badge[t];
          return (
            <button
              key={t}
              type="button"
              role="tab"
              id={`tab-${t}`}
              aria-selected={active}
              aria-controls={`panel-${t}`}
              onClick={() => select(t)}
              className={clsx(
                "inline-flex h-10 min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-1 text-xs transition-colors sm:shrink-0 sm:gap-2 sm:px-4 sm:text-sm",
                active ? "bg-surface font-semibold text-ink shadow-[0_1px_3px_rgb(38_51_45/0.12)]" : "text-ink-2 hover:text-ink",
              )}
            >
              {TAB_LABEL[t]}
              {b && (
                <span className={clsx("min-w-5 rounded-full px-1.5 text-center text-[11px] font-semibold tabular-nums", b.alert ? "bg-risk-high text-white" : "bg-line text-ink-2")}>
                  <bdi>{b.n}</bdi>
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === "impact" && <ServiceImpactPanel incident={incident} />}
        {tab === "tasks" && <TasksPanel incident={incident} />}
        {tab === "reports" && <ReportsPanel incident={incident} />}
        {tab === "log" && <TimelinePanel incident={incident} />}
      </div>
    </div>
  );
}

/** Closing checklist. Open items are warnings; the closing note is required (also enforced by the server). */
function ClosePanel({ incident, openTasks, servicesNotOk, onCancel }: { incident: Incident; openTasks: number; servicesNotOk: number; onCancel: () => void }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const checks = [
    { ok: openTasks === 0, text: openTasks === 0 ? "כל המשימות הושלמו" : `${openTasks} משימות עדיין פתוחות` },
    { ok: servicesNotOk === 0, text: servicesNotOk === 0 ? "כל השירותים המושפעים תקינים" : `${servicesNotOk} שירותים עדיין לא תקינים` },
  ];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    setBusy(true);
    const ok = await run(() => handlingApi.setStatus(incident.id, "RESOLVED", note.trim()), "האירוע נסגר");
    setBusy(false);
    if (ok) onCancel();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 rounded-2xl border border-line-strong bg-surface p-5 shadow-[0_8px_30px_-12px_rgb(38_51_45/0.25)]">
      <div>
        <h2 className="text-base font-semibold text-ink">סגירת האירוע</h2>
        <p className="mt-0.5 text-sm text-ink-2">בדקו שהכול חזר לשגרה וכתבו סיכום קצר לתיעוד</p>
      </div>
      <ul className="flex flex-wrap gap-2 text-sm">
        {checks.map((c) => (
          <li key={c.text} className={clsx("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5", c.ok ? "bg-green-wash text-green-ink" : "bg-status-degraded/10 text-status-degraded")}>
            {c.ok ? <CircleCheck aria-hidden className="size-4" /> : <CircleAlert aria-hidden className="size-4" />}
            {c.text}
          </li>
        ))}
      </ul>
      <label className="flex flex-col gap-1.5 text-sm text-ink-2">
        סיכום האירוע (חובה)
        <textarea
          required
          rows={3}
          maxLength={1000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="מה נעשה, מה הוחזר לפעולה ומה נשאר למעקב"
          className="rounded-lg border border-line-strong bg-surface p-3 text-sm text-ink focus:border-green-ink focus:outline-none"
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" className="rounded-lg" disabled={busy || !note.trim()}>
          {busy ? "סוגר…" : checks.every((c) => c.ok) ? "סגירת האירוע" : "סגירה למרות הפריטים הפתוחים"}
        </Button>
        <Button variant="quiet" className="rounded-lg" onClick={onCancel}>
          ביטול
        </Button>
      </div>
    </form>
  );
}

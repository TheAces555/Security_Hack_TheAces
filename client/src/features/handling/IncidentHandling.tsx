import clsx from "clsx";
import { ArrowRight, CircleAlert, CircleCheck } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { directRiskServiceKeys, reportCategory, type Incident, type IncidentDetailsResponse } from "@ccc/shared";
import { useAuth } from "../../app/auth.ts";
import { useCityStore } from "../../app/store.ts";
import { Button } from "../../app/ui.tsx";
import { handlingApi, run } from "./actions.ts";
import { IncidentHero } from "./IncidentHero.tsx";
import { ReportsPanel, TasksPanel, TimelinePanel } from "./sections.tsx";
import { ServiceImpactPanel } from "./ServiceImpactPanel.tsx";
import { IncidentTabs, useIncidentTab, type IncidentTab } from "./IncidentTabs.tsx";
import { OperationalIncidentAdvice } from "./OperationalIncidentAdvice.tsx";

/** Window 2 ("/incident/:id"): everything needed to handle one incident. */
export function IncidentHandling({ incident }: { incident: Incident }) {
  const role = useAuth((s) => s.me?.profile.role);
  const isCommander = role === "city_commander" || role === "admin";
  const { reports, tasks, serviceNodes, contradictions, timeline } = useCityStore();
  const risk = useCityStore((s) => s.riskByIncident.get(incident.id));
  const criteria = useCityStore((s) => s.criteriaByIncident.get(incident.id));
  const [details, setDetails] = useState<IncidentDetailsResponse | null>(null);
  const [closing, setClosing] = useState(false);
  const { tab, select } = useIncidentTab();

  // Owner name and assignable users come from the server (other profiles are not readable under RLS).
  useEffect(() => {
    let cancelled = false;
    handlingApi.details(incident.id).then((d) => !cancelled && setDetails(d), () => !cancelled && setDetails(null));
    return () => {
      cancelled = true;
    };
  }, [incident.id, incident.owner_user_id]);

  const own = useMemo(() => reports.filter((r) => r.incident_id === incident.id), [reports, incident.id]);
  const startedAt = criteria?.temporal.issue === "future_start" ? null : criteria?.temporal.startedAt ?? null;
  const category = useMemo(() => {
    const first = own.filter((report) => !report.is_duplicate).sort((a, b) => a.created_at.localeCompare(b.created_at))[0];
    return reportCategory(first, incident.domains);
  }, [own, incident.domains]);

  const openTasks = tasks.filter((t) => t.incident_id === incident.id && t.status !== "DONE").length;
  const directKeys = directRiskServiceKeys(risk);
  const servicesNotOk = serviceNodes.filter((n) => directKeys.includes(n.key) && n.status !== "OK").length;
  const openConflicts = contradictions.filter((c) => c.incident_id === incident.id && !c.resolved).length;
  const logCount = timeline.filter((t) => t.incident_id === incident.id).length;
  const associationReview = incident.correlation_reasons.find((reason) => reason.startsWith("בדיקת שיוך:"));

  const badge: Partial<Record<IncidentTab, { n: number; alert?: boolean } | null>> = {
    impact: servicesNotOk ? { n: servicesNotOk, alert: true } : null,
    tasks: openTasks ? { n: openTasks } : null,
    reports: own.length ? { n: own.length, alert: openConflicts > 0 } : null,
    log: logCount ? { n: logCount } : null,
  };

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5 p-3 sm:p-6">
      <Link to="/incident" className="inline-flex w-fit items-center gap-1.5 rounded-md text-sm text-ink-2 hover:text-ink">
        <ArrowRight aria-hidden className="size-4" />
        כל האירועים
      </Link>

      <IncidentHero incident={incident} category={category} startedAt={startedAt} risk={risk} isCommander={isCommander} details={details} onClose={() => setClosing(true)} />
      {associationReview && <p className="rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink-2">{associationReview}</p>}

      {closing && incident.status !== "RESOLVED" && <ClosePanel incident={incident} openTasks={openTasks} servicesNotOk={risk ? servicesNotOk : null} onCancel={() => setClosing(false)} />}

      <IncidentTabs tab={tab} select={select} badges={badge} />

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === "impact" && <ServiceImpactPanel incidentId={incident.id} risk={risk} criteria={criteria} canVerify={isCommander} />}
        {tab === "ai" && <OperationalIncidentAdvice incidentId={incident.id} />}
        {tab === "tasks" && <TasksPanel incident={incident} />}
        {tab === "reports" && <ReportsPanel incident={incident} />}
        {tab === "log" && <TimelinePanel incident={incident} />}
      </div>
    </div>
  );
}

/** Closing checklist. Open items are warnings; the closing note is required (also enforced by the server). */
function ClosePanel({ incident, openTasks, servicesNotOk, onCancel }: { incident: Incident; openTasks: number; servicesNotOk: number | null; onCancel: () => void }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const checks = [
    { ok: openTasks === 0, text: openTasks === 0 ? "כל המשימות הושלמו" : `${openTasks} משימות עדיין פתוחות` },
    { ok: servicesNotOk === 0, text: servicesNotOk === null ? "מצב השירותים המושפעים אינו זמין" : servicesNotOk === 0 ? "כל השירותים המושפעים תקינים" : `${servicesNotOk} שירותים עדיין לא תקינים` },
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

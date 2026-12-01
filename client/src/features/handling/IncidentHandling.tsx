import { ArrowRight } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router";
import {
  DOMAIN_HE,
  INCIDENT_STATUSES,
  INCIDENT_STATUS_HE,
  TREND_HE,
  type Incident,
  type IncidentDetailsResponse,
  type IncidentStatus,
} from "@ccc/shared";
import { useAuth } from "../../app/auth.ts";
import { useCityStore } from "../../app/store.ts";
import { Button, RiskScore } from "../../app/ui.tsx";
import { formatDateTime } from "../../lib/format.tsx";
import { handlingApi, run } from "./actions.ts";
import { ReportsPanel, ServiceImpactPanel, TasksPanel, TimelinePanel } from "./sections.tsx";
import { IncidentLocationPanel } from "./IncidentLocation.tsx";
import { field } from "./styles.ts";

/** Window 2 ("/incident/:id"): everything needed to handle one incident. */
export function IncidentHandling({ incident }: { incident: Incident }) {
  const role = useAuth((s) => s.me?.profile.role);
  const isCommander = role === "city_commander" || role === "admin";
  const { reports, tasks, serviceNodes } = useCityStore();
  const [details, setDetails] = useState<IncidentDetailsResponse | null>(null);
  const [closing, setClosing] = useState(false);

  // Owner name and assignable users come from the server (other profiles are not readable under RLS).
  useEffect(() => {
    let cancelled = false;
    handlingApi.details(incident.id).then((d) => !cancelled && setDetails(d), () => !cancelled && setDetails(null));
    return () => {
      cancelled = true;
    };
  }, [incident.id, incident.owner_user_id]);

  const own = useMemo(() => reports.filter((r) => r.incident_id === incident.id), [reports, incident.id]);
  const startedAt = useMemo(() => own.map((r) => r.occurred_at).sort()[0] ?? incident.created_at, [own, incident.created_at]);
  const attackType = useMemo(() => {
    const first = [...own].sort((a, b) => a.created_at.localeCompare(b.created_at))[0];
    const t = first?.claims?.attack_type;
    return typeof t === "string" && t ? t : incident.domains.map((d) => DOMAIN_HE[d]).join(", ");
  }, [own, incident.domains]);

  const openTasks = tasks.filter((t) => t.incident_id === incident.id && t.status !== "DONE").length;
  const servicesNotOk = serviceNodes.filter((n) => incident.affected_service_keys.includes(n.key) && n.status !== "OK").length;
  const resolved = incident.status === "RESOLVED";

  return (
    <div className="flex flex-col gap-4 p-3 sm:gap-5 sm:p-6">
      <Link to="/incident" className="inline-flex w-fit items-center gap-1.5 text-sm text-ink-2 hover:text-ink">
        <ArrowRight aria-hidden className="size-4" />
        כל השירותים המושפעים
      </Link>

      {/* 1. Header */}
      <header className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-lg font-semibold text-ink [overflow-wrap:anywhere] sm:text-xl">{incident.title_he}</h1>
            <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-2">
              <span>{attackType}</span>
              <span>
                התחיל: <bdi>{formatDateTime(startedAt)}</bdi>
              </span>
              <span>מגמה: {TREND_HE[incident.trend]}</span>
            </p>
          </div>
          <RiskScore score={incident.risk_score} />
        </div>

        <div className="flex flex-wrap items-end gap-4">
          <label className="flex min-w-0 flex-col gap-1 text-xs text-ink-3 max-sm:flex-1">
            סטטוס
            <select
              className={field}
              value={incident.status}
              disabled={!isCommander}
              title={isCommander ? undefined : "רק מפקד/ת האירוע משנה סטטוס"}
              onChange={(e) => {
                const next = e.target.value as IncidentStatus;
                if (next === "RESOLVED") setClosing(true);
                else void run(() => handlingApi.setStatus(incident.id, next), `הסטטוס עודכן: ${INCIDENT_STATUS_HE[next]}`);
              }}
            >
              {INCIDENT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {INCIDENT_STATUS_HE[s]}
                </option>
              ))}
            </select>
          </label>

          <label className="flex min-w-0 flex-col gap-1 text-xs text-ink-3 max-sm:flex-1">
            אחראי על האירוע
            <select
              className={`${field} sm:min-w-44`}
              value={incident.owner_user_id ?? ""}
              disabled={!isCommander || !details}
              title={isCommander ? undefined : "רק מפקד/ת האירוע משייך/ת אחראי"}
              onChange={(e) => void run(() => handlingApi.setOwner(incident.id, e.target.value || null), "האחראי עודכן")}
            >
              <option value="">ללא אחראי</option>
              {details?.cityUsers.map((u) => (
                <option key={u.userId} value={u.userId}>
                  {u.fullName}
                </option>
              ))}
            </select>
          </label>

          {isCommander && !resolved && !closing && (
            <Button className="ms-auto max-sm:w-full" onClick={() => setClosing(true)}>
              סגירת האירוע
            </Button>
          )}
        </div>

        {closing && !resolved && <ClosePanel incident={incident} openTasks={openTasks} servicesNotOk={servicesNotOk} onCancel={() => setClosing(false)} />}
        {!isCommander && <p className="text-xs text-ink-3">שינוי סטטוס, שיוך אחראי וסגירה: מפקד/ת האירוע בלבד.</p>}
      </header>

      <div className="grid gap-4 sm:gap-5 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <ServiceImpactPanel incident={incident} />
          <TasksPanel incident={incident} />
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <IncidentLocationPanel incident={incident} />
          <ReportsPanel incident={incident} />
          <TimelinePanel incident={incident} />
        </div>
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
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-md border border-line bg-sunken/60 p-4">
      <h2 className="text-sm font-semibold text-ink">סגירת האירוע</h2>
      <ul className="flex flex-col gap-1 text-sm">
        {checks.map((c) => (
          <li key={c.text} className={c.ok ? "text-green-ink" : "text-status-degraded"}>
            <span aria-hidden>{c.ok ? "✓" : "!"}</span> {c.text}
          </li>
        ))}
      </ul>
      <label className="flex flex-col gap-1 text-xs text-ink-3">
        הערת סיכום (חובה)
        <textarea
          required
          rows={2}
          maxLength={1000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="מה נעשה, מה הוחזר לפעולה ומה נשאר למעקב"
          className="rounded-md border border-line-strong bg-surface p-2 text-sm text-ink focus:border-green-ink focus:outline-none"
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={busy || !note.trim()}>
          {busy ? "סוגר…" : checks.every((c) => c.ok) ? "סגירת האירוע" : "סגירה למרות הפריטים הפתוחים"}
        </Button>
        <Button variant="quiet" onClick={onCancel}>
          ביטול
        </Button>
      </div>
    </form>
  );
}

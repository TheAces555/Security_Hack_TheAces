/**
 * Blocking window for critical incidents from external sources. Mounted once by the app shell.
 * It stays until someone presses a button: Escape and clicking outside do not close it.
 */
import { Siren } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { DOMAIN_HE } from "@ccc/shared";
import { incidentPath } from "../../../app/nav.ts";
import { useCityStore } from "../../../app/store.ts";
import { Button, RiskScore } from "../../../app/ui.tsx";
import { api } from "../../../lib/api.ts";
import { Num, formatTime } from "../../../lib/format.tsx";
import { criticalAlerts, newIncidentHeading, type CriticalAlert } from "./critical.ts";

export function CriticalAlertDialog() {
  const incidents = useCityStore((s) => s.incidents);
  const reports = useCityStore((s) => s.reports);
  const risks = useCityStore((s) => s.riskByIncident);
  const live = useCityStore((s) => s.status === "live");
  const alerts = useMemo(() => criticalAlerts(incidents, reports, risks), [incidents, reports, risks]);
  const current = live ? alerts[0] : undefined;
  return current ? <AlertWindow key={current.incident.id} alert={current} more={alerts.length - 1} /> : null;
}

function AlertWindow({ alert, more }: { alert: CriticalAlert; more: number }) {
  const ref = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { incident, reports } = alert;

  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
    return () => el?.close();
  }, []);

  /** Marks the reports seen; the realtime update then closes the window for everyone in the city. */
  async function acknowledge(open: boolean) {
    setBusy(true);
    setError(null);
    try {
      await Promise.all(reports.map((r) => api.post(`/reports/${r.id}/seen`)));
      // Do not wait for realtime to close our own window.
      for (const r of reports) useCityStore.getState().upsertRow("reports", { ...r, seen_by_city: true });
      if (open) void navigate(incidentPath(incident.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "האישור לא נשמר");
      setBusy(false);
    }
  }

  const source = reports[0]!;
  return (
    <dialog
      ref={ref}
      role="alertdialog"
      aria-labelledby="critical-alert-title"
      aria-describedby="critical-alert-body"
      onCancel={(e) => e.preventDefault()}
      onKeyDown={(e) => e.key === "Escape" && e.preventDefault()}
      className="toast-in m-auto w-[min(34rem,calc(100vw-2rem))] overflow-hidden rounded-lg border-2 border-risk-critical bg-surface p-0 text-ink shadow-[0_18px_60px_rgb(38_51_45/0.4)] backdrop:bg-ink/55"
    >
      <div className="flex items-center gap-3 bg-risk-critical px-5 py-3 text-white">
        <Siren aria-hidden className="size-6 shrink-0" />
        <h2 id="critical-alert-title" className="text-lg font-semibold">
          {alert.isNew ? newIncidentHeading(incident) : "עדכון קריטי לאירוע פתוח"}
        </h2>
      </div>
      <div id="critical-alert-body" className="flex flex-col gap-3 p-5">
        {/* Titles come from external reports: rendered as plain text only. */}
        <p className="text-lg font-semibold [overflow-wrap:anywhere]">{incident.title_he}</p>
        {source.title_he !== incident.title_he && <p className="text-sm text-ink-2 [overflow-wrap:anywhere]">דיווח: {source.title_he}</p>}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-ink-2">
          <RiskScore score={alert.risk.score} band={alert.risk.band} />
          <span>{incident.domains.map((d) => DOMAIN_HE[d]).join(", ")}</span>
          <span>
            התקבל ב-<Num>{formatTime(source.created_at)}</Num>
          </span>
        </div>
        {more > 0 && (
          <p className="text-sm font-medium text-risk-critical">
            ממתינות עוד <Num>{more}</Num> התרעות קריטיות
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-status-down">
            {error}
          </p>
        )}
        <div className="mt-1 flex flex-wrap justify-end gap-2">
          <Button disabled={busy} onClick={() => void acknowledge(false)}>
            אישרתי קבלה
          </Button>
          <Button autoFocus variant="primary" disabled={busy} onClick={() => void acknowledge(true)}>
            לטיפול באירוע
          </Button>
        </div>
      </div>
    </dialog>
  );
}

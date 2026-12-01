import { Navigate, useParams } from "react-router";
import { DOMAIN_HE, INCIDENT_STATUS_HE, PRIORITY_HE, TASK_STATUS_HE, TIMELINE_KIND_HE, TREND_HE } from "@ccc/shared";
import { useCityStore } from "../../app/store.ts";
import { EmptyState, PageHeader, Panel, RiskScore } from "../../app/ui.tsx";
import { Num, formatTime } from "../../lib/format.tsx";

/** Placeholder for "טיפול באירוע" (Team B). /incident without an id opens the highest-risk open incident. */
export function IncidentPage() {
  const { id } = useParams();
  const { incidents, reports, tasks, timeline, resources, status } = useCityStore();

  if (!id) {
    const top = [...incidents].filter((i) => i.status !== "RESOLVED").sort((a, b) => b.risk_score - a.risk_score)[0];
    if (top) return <Navigate to={`/incident/${top.id}`} replace />;
    return <div className="p-6"><PageHeader title="טיפול באירוע" owner="צוות B" /><EmptyState>{status === "live" ? "אין אירועים פתוחים" : "טוען…"}</EmptyState></div>;
  }

  const incident = incidents.find((i) => i.id === id);
  if (!incident) return <div className="p-6"><EmptyState>{status === "live" ? "האירוע לא נמצא בעיר הזו" : "טוען…"}</EmptyState></div>;

  const own = <T extends { incident_id: string | null }>(rows: T[]) => rows.filter((r) => r.incident_id === id);
  const resourceName = (rid: string | null) => resources.find((r) => r.id === rid)?.name_he ?? "לא שובץ";

  return (
    <div className="flex flex-col gap-5 p-6">
      <PageHeader title={incident.title_he} owner="צוות B">
        <RiskScore score={incident.risk_score} />
      </PageHeader>
      <p className="flex flex-wrap gap-x-5 text-sm text-ink-2">
        <span>{INCIDENT_STATUS_HE[incident.status]}</span>
        <span>מגמה: {TREND_HE[incident.trend]}</span>
        <span>{incident.domains.map((d) => DOMAIN_HE[d]).join(", ")}</span>
      </p>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="דיווחים מקוריים">
          <ul>
            {own(reports).map((r) => (
              <li key={r.id} className="border-b border-line px-4 py-3 last:border-b-0">
                <p className="font-medium">{r.title_he}</p>
                {/* Untrusted external text: rendered as plain text only. */}
                <p className="mt-1 text-sm text-ink-2">{r.description_he}</p>
                <p className="mt-1 text-xs text-ink-3">
                  <Num>{formatTime(r.occurred_at)}</Num>, ודאות <Num>{Math.round(r.confidence * 100)}%</Num>
                </p>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="משימות">
          {own(tasks).length === 0 ? (
            <EmptyState>אין משימות לאירוע</EmptyState>
          ) : (
            <ul>
              {own(tasks).map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 last:border-b-0">
                  <span>{t.title_he}</span>
                  <span className="shrink-0 text-xs text-ink-3">
                    {PRIORITY_HE[t.priority]}, {TASK_STATUS_HE[t.status]}, {resourceName(t.assigned_resource_id)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="ציר זמן">
        <ol>
          {own(timeline)
            .sort((a, b) => b.ts.localeCompare(a.ts))
            .map((e) => (
              <li key={e.id} className="grid grid-cols-[4rem_5rem_1fr] gap-3 border-b border-line px-4 py-2.5 text-sm last:border-b-0">
                <Num className="text-ink-3">{formatTime(e.ts)}</Num>
                <span className="text-ink-3">{TIMELINE_KIND_HE[e.kind]}</span>
                <span>{e.text_he}</span>
              </li>
            ))}
        </ol>
      </Panel>
    </div>
  );
}

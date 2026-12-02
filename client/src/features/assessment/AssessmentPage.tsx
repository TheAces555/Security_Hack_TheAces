import { useMemo } from "react";
import { Navigate, useSearchParams } from "react-router";
import { useCityStore } from "../../app/store.ts";
import { EmptyState, PageHeader, Panel, ServiceStatusMark } from "../../app/ui.tsx";
import { Num } from "../../lib/format.tsx";
import { RiskPriorityPanel } from "./RiskPriorityPanel.tsx";
import { ResourceAllocationPanel } from "./ResourceAllocationPanel.tsx";

/** Assessment with calculated prioritisation, headline figures and service status. */
export function AssessmentPage() {
  const [params] = useSearchParams();
  if (params.get("data") === "demo") return <Navigate to="/incident?data=demo" replace />;

  return <div className="flex flex-col gap-5 p-6">
    <PageHeader title="הערכת מצב" />
    <OperationalAssessment />
  </div>;
}

function OperationalAssessment() {
  const { city, incidents, serviceNodes, tasks, contradictions, briefings } = useCityStore();
  const briefing = useMemo(() => briefings.filter((item) => !item.payload.exerciseAi)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0], [briefings]);
  const impacted = serviceNodes.filter((n) => n.status !== "OK");
  const figures = [
    { label: "אירועים פתוחים", value: incidents.filter((i) => i.status !== "RESOLVED").length },
    { label: "שירותים שאינם תקינים", value: impacted.length },
    { label: "משימות קריטיות בלי צוות", value: tasks.filter((t) => t.priority === "CRITICAL" && !t.assigned_resource_id && t.status !== "DONE").length },
    { label: "דיווחים סותרים לבירור", value: contradictions.filter((c) => !c.resolved).length },
  ];

  return (
    <>
      <dl className="grid grid-cols-2 rounded-lg border border-line bg-surface md:grid-cols-4">
        {figures.map((f) => (
          <div key={f.label} className="border-line px-5 py-4 [&:not(:last-child)]:border-e">
            <dd className="text-2xl font-semibold leading-none"><Num>{f.value}</Num></dd>
            <dt className="mt-2 text-xs text-ink-3">{f.label}</dt>
          </div>
        ))}
      </dl>

      {city && <RiskPriorityPanel key={city.id} />}
      {city && <ResourceAllocationPanel key={`allocation-${city.id}`} />}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <Panel title="תדריך שמור" action={briefing && <span className="text-xs text-ink-3">{briefing.generated_by === "AI" ? "נוצר בבינה מלאכותית" : "נוצר לפי כללים"}</span>}>
          {!briefing ? (
            <EmptyState>עדיין אין תדריך</EmptyState>
          ) : (
            <div className="flex flex-col gap-4 p-4 text-sm leading-relaxed">
              <p className="text-base">{briefing.payload.summary_he}</p>
              <Section title="עובדות" items={briefing.payload.facts?.map((f) => f.text_he)} />
              <Section title="הנחות שלא אומתו" items={briefing.payload.assumptions?.map((f) => f.text_he)} />
              <Section title="תחזית שנשמרה בתדריך" items={briefing.payload.predictions?.map((p) => `בעוד ${p.in_minutes} דק׳: ${p.text_he}`)} />
            </div>
          )}
        </Panel>
        <Panel title="שירותים קריטיים">
          <ul>
            {[...serviceNodes]
              .sort((a, b) => Number(a.status === "OK") - Number(b.status === "OK") || b.criticality - a.criticality)
              .map((n) => (
                <li key={n.id} className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5 last:border-b-0">
                  <span>{n.name_he}</span>
                  <ServiceStatusMark status={n.status} />
                </li>
              ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}

function Section({ title, items }: { title: string; items?: string[] }) {
  if (!items?.length) return null;
  return (
    <div>
      <h3 className="mb-1 text-xs font-semibold text-ink-2">{title}</h3>
      <ul className="list-disc ps-5 marker:text-ink-3">
        {items.map((t) => <li key={t}>{t}</li>)}
      </ul>
    </div>
  );
}

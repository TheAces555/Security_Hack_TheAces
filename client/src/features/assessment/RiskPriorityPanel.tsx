import { useMemo, type ReactNode } from "react";
import { Link } from "react-router";
import { REPORTED_SEVERITY_HE, RISK_LEVEL_HE, type CityRiskAssessment, type IncidentRiskResult, type RiskCriterion } from "@ccc/shared";
import { incidentPath } from "../../app/nav.ts";
import { refreshCityRisk, useCityStore } from "../../app/store.ts";
import { Button, EmptyState, Panel, formatRiskValue } from "../../app/ui.tsx";
import { formatTime, Num } from "../../lib/format.tsx";
import { CascadeImpactGroups, cascadeServices } from "./CascadeImpactGroups.tsx";

const criterionLabels: Record<RiskCriterion, string> = {
  criticality: "חיוניות השירותים", extent: "היקף הפגיעה", urgency: "דחיפות", time: "תרומת הזמן", cascade: "השפעות שרשרת",
};
const assessmentLabels: Record<IncidentRiskResult["assessment"], string> = {
  complete: "ציון מלא", partial: "אומדן חלקי", insufficient: "נדרשת הערכה נוספת",
};
const show = (value: number | null) => value === null ? "—" : formatRiskValue(value);

export function RiskPriorityPanel() {
  const serviceNodes = useCityStore((s) => s.serviceNodes);
  const services = useMemo(() => cascadeServices(serviceNodes), [serviceNodes]);
  const data = useCityStore((s) => s.risk);
  const error = useCityStore((s) => s.riskError);
  const criteria = useCityStore((s) => s.criteriaByIncident);
  return <RiskAssessmentPanel data={data} error={error} refresh={refreshCityRisk} incidentPathFor={incidentPath} details={(id) => {
    const cascade = criteria.get(id)?.cascade;
    return cascade && <CascadeImpactGroups cascade={cascade} services={services} />;
  }} />;
}

export function RiskAssessmentPanel({ data, error, refresh, incidentPathFor, details }: {
  data: CityRiskAssessment | null;
  error?: string | null;
  refresh?: () => void;
  incidentPathFor?: (id: string) => string;
  details?: (incidentId: string) => ReactNode;
}) {
  return (
    <Panel title="דירוג סיכון מחושב" action={
      <div className="flex flex-wrap items-center gap-2">
        {data && <span className="text-xs text-ink-3">חושב ב־<Num>{formatTime(data.asOf)}</Num></span>}
        {refresh && <Button variant="quiet" onClick={refresh}>חישוב מחדש</Button>}
      </div>
    }>
      {error && <p role="status" className="border-b border-line px-4 py-2 text-sm text-risk-high">{error}</p>}
      {!data && !error && <EmptyState>מחשב את דירוג הסיכון…</EmptyState>}
      {data && <>
        {data.active.length ? <RiskList incidents={data.active} incidentPathFor={incidentPathFor} details={details} /> : <EmptyState>אין אירועים פעילים בתמונת המצב</EmptyState>}
        {data.closed.length > 0 && (
          <details className="border-t border-line">
            <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-ink">אירועים סגורים <Num>({data.closed.length})</Num></summary>
            <RiskList incidents={data.closed} incidentPathFor={incidentPathFor} details={details} />
          </details>
        )}
        {data.active.length > 0 && <Sensitivity data={data} />}
      </>}
    </Panel>
  );
}

function RiskList({ incidents, incidentPathFor, details }: {
  incidents: readonly IncidentRiskResult[];
  incidentPathFor?: (id: string) => string;
  details?: (incidentId: string) => ReactNode;
}) {
  return (
    <ol className="divide-y divide-line">
      {incidents.map((incident) => (
        <li key={incident.incidentId}>
          <details>
            <summary className="cursor-pointer px-4 py-3.5 hover:bg-sunken">
              <span className="inline-flex w-[calc(100%-1.5rem)] flex-wrap items-baseline justify-between gap-x-5 gap-y-2 align-middle">
                <span className="min-w-0 break-words text-sm font-semibold text-ink">
                  {incident.rank !== null && <Num className="me-2 text-ink-3">{incident.rank}.</Num>}
                  {incident.titleHe}
                </span>
                <RiskSummary incident={incident} />
              </span>
            </summary>
            <div className="space-y-3 border-t border-line px-4 py-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-2">
                <span>חומרה מדווחת מרבית · {incident.reportedSeverity === null ? "לא ידועה" : REPORTED_SEVERITY_HE[incident.reportedSeverity]}</span>
                {incidentPathFor && <Link to={incidentPathFor(incident.incidentId)} className="font-semibold text-ink underline-offset-4 hover:underline">פתיחת האירוע</Link>}
              </div>
              <RiskCriteriaTable incident={incident} />
              {details?.(incident.incidentId)}
            </div>
          </details>
        </li>
      ))}
    </ol>
  );
}

export function RiskSummary({ incident }: { incident: IncidentRiskResult }) {
  return <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-ink-3">
    <span className={incident.assessment === "complete" ? "font-medium text-ink" : "font-medium text-brown-ink"}>{assessmentLabels[incident.assessment]}</span>
    {incident.score !== null && <Num className="text-base font-semibold text-ink">{show(incident.score)}</Num>}
    {incident.score === null && incident.estimate !== null && <span>אומדן ראשוני <Num>{show(incident.estimate)}</Num></span>}
    {incident.band && <span>{RISK_LEVEL_HE[incident.band]}</span>}
    <span>כיסוי <Num>{incident.coveragePercent}%</Num></span>
    {incident.assessment !== "complete" && <span>טווח <Num>{show(incident.range.min)}–{show(incident.range.max)}</Num></span>}
  </span>;
}

export function RiskCriteriaTable({ incident }: { incident: IncidentRiskResult }) {
  const partial = incident.assessment !== "complete";
  return <div className="overflow-x-auto">
    <table className="w-full text-start text-xs sm:min-w-[31rem]">
      <thead className="bg-sunken text-ink-2">
        <tr>
          <th scope="col" className="p-1 sm:p-2 text-start">קריטריון</th>
          <th scope="col" className="p-1 sm:p-2 text-start">ערך</th>
          <th scope="col" className="p-1 sm:p-2 text-start">משקל</th>
          <th scope="col" className="p-1 sm:p-2 text-start">נקודות לפי המשקל</th>
          {partial && <th scope="col" className="p-1 sm:p-2 text-start">נקודות באומדן</th>}
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {incident.criteria.map((criterion) => (
          <tr key={criterion.key}>
            <th scope="row" className="p-1 sm:p-2 text-start font-medium text-ink">
              {criterionLabels[criterion.key]}
              <span className="mt-0.5 block font-normal text-ink-3">{criterion.explanationHe}</span>
            </th>
            <td className="p-1 sm:p-2"><Num>{show(criterion.value)}</Num></td>
            <td className="p-1 sm:p-2"><Num>{criterion.weightPercent}%</Num></td>
            <td className="p-1 sm:p-2"><Num>{show(criterion.weightedPoints)}</Num></td>
            {partial && <td className="p-1 sm:p-2"><Num>{show(criterion.estimatePoints)}</Num></td>}
          </tr>
        ))}
      </tbody>
    </table>
  </div>;
}

function Sensitivity({ data }: { data: CityRiskAssessment }) {
  const { weights, changes } = data.sensitivity;
  const movers = new Map(changes.filter((item) => item.baselineRank !== item.alternativeRank).map((item) => [item.incidentId, item]));
  return (
    <details className="border-t border-line px-4 py-3">
      <summary className="cursor-pointer text-sm font-medium text-ink">רגישות למשקלים</summary>
      <p className="mt-2 text-xs text-ink-2">בתרחיש החלופי משקל החיוניות הוא <Num>{weights.criticality}%</Num> ומשקל ההיקף הוא <Num>{weights.extent}%</Num>.</p>
      {movers.size === 0 ? <p className="mt-1 text-xs text-ink-3">סדר העדיפויות נשמר בתרחיש הזה</p> : (
        <ul className="mt-2 space-y-1 text-xs text-ink-2">
          {data.active.flatMap(({ incidentId, titleHe }) => {
            const change = movers.get(incidentId);
            return change ? <li key={incidentId}>{titleHe} · דירוג בסיס <Num>{change.baselineRank ?? "—"}</Num> · דירוג חלופי <Num>{change.alternativeRank ?? "—"}</Num></li> : [];
          })}
        </ul>
      )}
    </details>
  );
}

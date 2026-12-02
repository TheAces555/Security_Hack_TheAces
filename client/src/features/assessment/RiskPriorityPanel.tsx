import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { REPORTED_SEVERITY_HE, RISK_LEVEL_HE, type CityRiskAssessment, type IncidentRiskResult, type RiskCriterion } from "@ccc/shared";
import { incidentPath } from "../../app/nav.ts";
import { useCityStore } from "../../app/store.ts";
import { Button, EmptyState, Panel } from "../../app/ui.tsx";
import { api } from "../../lib/api.ts";
import { formatTime, Num } from "../../lib/format.tsx";

const criterionLabels: Record<RiskCriterion, string> = {
  criticality: "חיוניות השירותים", extent: "היקף הפגיעה", urgency: "דחיפות", time: "תרומת הזמן", cascade: "השפעות שרשרת",
};
const assessmentLabels: Record<IncidentRiskResult["assessment"], string> = {
  complete: "ציון מלא", partial: "אומדן חלקי", insufficient: "נדרשת הערכה נוספת",
};
const number = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 2 });
const show = (value: number | null) => value === null ? "—" : number.format(value);

export function RiskPriorityPanel({ cityId }: { cityId: string }) {
  const incidents = useCityStore((s) => s.incidents);
  const reports = useCityStore((s) => s.reports);
  const serviceNodes = useCityStore((s) => s.serviceNodes);
  const timeline = useCityStore((s) => s.timeline);
  const names = useMemo(() => new Map(serviceNodes.map((node) => [node.key, node.name_he])), [serviceNodes]);
  const [data, setData] = useState<CityRiskAssessment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let pending = false;
    const load = async () => {
      if (pending) return;
      pending = true;
      try {
        const result = await api.get<CityRiskAssessment>("/assessment/summary");
        if (!cancelled) {
          setData(result);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "טעינת דירוג הסיכון נכשלה");
      } finally {
        pending = false;
      }
    };
    const initial = window.setTimeout(load, 150);
    const timer = window.setInterval(load, 30_000);
    return () => {
      cancelled = true;
      window.clearTimeout(initial);
      window.clearInterval(timer);
    };
  }, [cityId, incidents, reports, serviceNodes, timeline, refresh]);

  return (
    <Panel title="דירוג סיכון מחושב" action={
      <div className="flex flex-wrap items-center gap-2">
        {data && <span className="text-xs text-ink-3">חושב ב־<Num>{formatTime(data.asOf)}</Num></span>}
        <Button variant="quiet" onClick={() => setRefresh((value) => value + 1)}>חישוב מחדש</Button>
      </div>
    }>
      {error && <p role="status" className="border-b border-line px-4 py-2 text-sm text-risk-high">{error}</p>}
      {!data && !error && <EmptyState>מחשב את דירוג הסיכון…</EmptyState>}
      {data && <>
        {data.active.length ? <RiskList incidents={data.active} names={names} /> : <EmptyState>אין אירועים פעילים בעיר</EmptyState>}
        {data.closed.length > 0 && (
          <details className="border-t border-line">
            <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-ink">אירועים סגורים <Num>({data.closed.length})</Num></summary>
            <RiskList incidents={data.closed} names={names} />
          </details>
        )}
        {data.active.length > 0 && <Sensitivity data={data} />}
      </>}
    </Panel>
  );
}

function RiskList({ incidents, names }: { incidents: readonly IncidentRiskResult[]; names: ReadonlyMap<string, string> }) {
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
                <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-ink-3">
                  <span className={incident.assessment === "complete" ? "font-medium text-ink" : "font-medium text-brown-ink"}>{assessmentLabels[incident.assessment]}</span>
                  {incident.estimate !== null && <Num className="text-base font-semibold text-ink">{show(incident.estimate)}</Num>}
                  {incident.band && <span>{RISK_LEVEL_HE[incident.band]}</span>}
                  <span>כיסוי <Num>{incident.coveragePercent}%</Num></span>
                  {incident.assessment !== "complete" && <span>טווח <Num>{show(incident.range.min)}–{show(incident.range.max)}</Num></span>}
                </span>
              </span>
            </summary>
            <div className="space-y-3 border-t border-line px-4 py-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-2">
                <span>חומרה מדווחת מרבית · {incident.reportedSeverity === null ? "לא ידועה" : REPORTED_SEVERITY_HE[incident.reportedSeverity]}</span>
                <Link to={incidentPath(incident.incidentId)} className="font-semibold text-ink underline-offset-4 hover:underline">פתיחת האירוע</Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs sm:min-w-[34rem]">
                  <thead className="bg-sunken text-ink-2">
                    <tr>
                      <th scope="col" className="p-2 text-start">קריטריון</th>
                      <th scope="col" className="p-2 text-start">ערך</th>
                      <th scope="col" className="p-2 text-start">משקל</th>
                      <th scope="col" className="p-2 text-start">תרומה {incident.assessment === "complete" ? "לציון" : "לאומדן"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {incident.criteria.map((criterion) => (
                      <tr key={criterion.key}>
                        <th scope="row" className="p-2 text-start font-medium text-ink">
                          {criterionLabels[criterion.key]}
                          <span className="mt-0.5 block font-normal text-ink-3">{criterion.explanationHe}</span>
                        </th>
                        <td className="p-2"><Num>{show(criterion.value)}</Num></td>
                        <td className="p-2"><Num>{criterion.weightPercent}%</Num></td>
                        <td className="p-2"><Num>{show(criterion.estimatePoints)}</Num></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <dl className="grid gap-2 text-xs text-ink-2 sm:grid-cols-3">
                {([["מאומתים", incident.impacts.verified], ["מדווחים", incident.impacts.reported], ["השפעה אפשרית", incident.impacts.possible]] as const)
                  .filter(([, keys]) => keys.length).map(([label, keys]) => (
                    <div key={label} className="rounded-md bg-sunken px-2.5 py-2">
                      <dt className="font-semibold text-ink">{label}</dt>
                      <dd className="mt-0.5">{keys.map((key) => names.get(key) ?? key).join(", ")}</dd>
                    </div>
                  ))}
              </dl>
            </div>
          </details>
        </li>
      ))}
    </ol>
  );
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

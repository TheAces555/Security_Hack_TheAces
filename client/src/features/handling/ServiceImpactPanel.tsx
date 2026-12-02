import clsx from "clsx";
import { useState, type FormEvent } from "react";
import {
  DOMAIN_HE, REPORT_EVENT_TYPE_HE, SERVICE_STATUSES, SERVICE_STATUS_HE,
  type IncidentCriteriaResponse, type IncidentRiskResult, type ServiceStatus, type TemporalIssue,
} from "@ccc/shared";
import { refreshCityRisk, useCityStore } from "../../app/store.ts";
import { Button, EmptyState, Panel, ServiceStatusMark, formatRiskValue } from "../../app/ui.tsx";
import { formatDateTime, formatTime, Num } from "../../lib/format.tsx";
import { RiskCriteriaTable, RiskSummary } from "../assessment/RiskPriorityPanel.tsx";
import { CascadeImpactGroups, cascadeServices } from "../assessment/CascadeImpactGroups.tsx";
import { handlingApi, run } from "./actions.ts";
import { fieldSm } from "./styles.ts";

const temporalIssues: Record<TemporalIssue, string> = {
  missing_start: "חסר מועד התחלה בדיווח משויך",
  invalid_start: "מועד ההתחלה המדווח אינו תקין",
  future_start: "מועד ההתחלה מאוחר ממועד החישוב",
  missing_resolution: "חסר מועד סגירה לאירוע",
  invalid_resolution: "מועד הסגירה אינו תואם את מועד ההתחלה",
  future_resolution: "מועד הסגירה מאוחר ממועד החישוב",
};

export function ServiceImpactPanel({ incidentId, risk, criteria, canVerify }: {
  incidentId: string;
  risk: IncidentRiskResult | undefined;
  criteria: IncidentCriteriaResponse | undefined;
  canVerify: boolean;
}) {
  const nodes = useCityStore((s) => s.serviceNodes);
  const error = useCityStore((s) => s.riskError);
  if (!criteria || !risk) return <Panel>
    <EmptyState>{error ? "נתוני הערכת הסיכון אינם זמינים" : "מחשב את מצב האירוע והשפעתו…"}</EmptyState>
    {canVerify && <VerifyImpactForm incidentId={incidentId} />}
  </Panel>;

  const { temporal, cascade } = criteria;
  const timeProfile = temporal.profile === "DEFAULT" ? "ברירת מחדל" :
    (Object.hasOwn(REPORT_EVENT_TYPE_HE, temporal.profile) ? REPORT_EVENT_TYPE_HE[temporal.profile as keyof typeof REPORT_EVENT_TYPE_HE]
      : DOMAIN_HE[temporal.profile as keyof typeof DOMAIN_HE]);
  const calculatedAt = <span className="text-xs text-ink-3">חושב ב־<Num>{formatTime(criteria.asOf)}</Num></span>;
  return <div className="grid gap-5">
    <Panel title="פגיעות ישירות והשפעות שרשרת" action={calculatedAt}>
      <CascadeImpactGroups cascade={cascade} services={cascadeServices(nodes)} renderDirectControls={(key) => {
        const node = nodes.find((item) => item.key === key);
        return node && <div className="mt-auto flex flex-wrap items-center gap-2">
          <ServiceStatusMark status={node.status} />
          <label className="flex items-center gap-2 text-xs text-ink-3">
            עדכון מצב
            <select className={clsx(fieldSm, "flex-1")} value={node.status}
              onChange={(event) => {
                const status = event.target.value as ServiceStatus;
                void run(() => handlingApi.setServiceStatus(key, status, incidentId), `${node.name_he} · ${SERVICE_STATUS_HE[status]}`);
              }}>
              {SERVICE_STATUSES.map((status) => <option key={status} value={status}>{SERVICE_STATUS_HE[status]}</option>)}
            </select>
          </label>
        </div>;
      }} />
      {canVerify && <VerifyImpactForm incidentId={incidentId} />}
    </Panel>

    <Panel title="פירוט חישוב הסיכון" action={calculatedAt} className="lg:col-span-2">
      <div className="space-y-3 p-4">
        <RiskSummary incident={risk} />
        <RiskCriteriaTable incident={risk} />
        <p className="text-xs text-ink-2">החישוב מסכם את הנקודות מהקריטריונים הידועים ומנרמל אותן לפי כיסוי המידע.</p>
        <div className="space-y-2 border-t border-line pt-3 text-xs text-ink-2">
          <h3 className="font-semibold text-ink">תרומת הזמן</h3>
          {temporal.score !== null && temporal.elapsedMinutes !== null ?
            <p>ערך <Num>{formatRiskValue(temporal.score)}</Num> · חלפו <Num>{formatRiskValue(temporal.elapsedMinutes)}</Num> דקות · פרופיל {timeProfile} · אופק חישוב <Num>{temporal.horizonMinutes}</Num> דקות · מקדם סטטוס <Num>{temporal.statusMultiplier}</Num></p>
            : <p>{temporal.issue ? temporalIssues[temporal.issue] : "תרומת הזמן אינה זמינה"}</p>}
          <p>{temporal.startedAt && <>התחלה מדווחת <Num>{formatDateTime(temporal.startedAt)}</Num></>}
            {temporal.firstReceivedAt && <>{temporal.startedAt && " · "}קבלה ראשונה <Num>{formatDateTime(temporal.firstReceivedAt)}</Num></>}
            {temporal.resolvedAt && <> · סגירה <Num>{formatDateTime(temporal.resolvedAt)}</Num></>}</p>
        </div>
      </div>
    </Panel>
  </div>;
}

function VerifyImpactForm({ incidentId }: { incidentId: string }) {
  const nodes = useCityStore((s) => s.serviceNodes);
  const [key, setKey] = useState("");
  const [status, setStatus] = useState<ServiceStatus>("DOWN");
  const [busy, setBusy] = useState(false);
  if (!nodes.length) return null;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    const ok = await run(() => handlingApi.setServiceStatus(key, status, incidentId, true), "אימות מצב השירות נשמר");
    if (ok) refreshCityRisk();
    setBusy(false);
  };

  return <form onSubmit={submit} className="flex flex-wrap items-end gap-2 border-t border-line p-3 text-xs text-ink-2">
    <label className="grid gap-1">שירות לאימות
      <select required value={key} onChange={(event) => setKey(event.target.value)} className={fieldSm}>
        <option value="">בחירת שירות</option>
        {nodes.map((node) => <option key={node.key} value={node.key}>{node.name_he}</option>)}
      </select>
    </label>
    <label className="grid gap-1">מצב מאומת
      <select value={status} onChange={(event) => setStatus(event.target.value as ServiceStatus)} className={fieldSm}>
        {(["DOWN", "DEGRADED", "OK"] as const).map((value) => <option key={value} value={value}>{SERVICE_STATUS_HE[value]}</option>)}
      </select>
    </label>
    <Button type="submit" className="h-8 text-xs" disabled={busy || !key}>תיעוד אימות באירוע</Button>
    {key === "power_grid" && <p className="basis-full text-brown-ink">אימות זה יתועד לרשת החשמל העירונית. יש לאמת את היקף הפגיעה לפני השיוך.</p>}
  </form>;
}

import { useMemo } from "react";
import { Link } from "react-router";
import { DOMAIN_HE, INCIDENT_STATUS_HE } from "@ccc/shared";
import { incidentPath } from "../../app/nav.ts";
import { useCityStore } from "../../app/store.ts";
import { EmptyState, PageHeader, Panel, RiskScore } from "../../app/ui.tsx";
import { Num, formatRelative } from "../../lib/format.tsx";
import { StatusMap } from "./StatusMap.tsx";

/** Placeholder for "סטטוס אירועים" (Team A): map, open incidents by risk, unseen external reports. */
export function StatusPage() {
  const { city, incidents, serviceNodes, reports } = useCityStore();
  const open = useMemo(() => incidents.filter((i) => i.status !== "RESOLVED").sort((a, b) => b.risk_score - a.risk_score), [incidents]);
  const unseen = reports.filter((r) => !r.seen_by_city).length;
  const now = new Date();

  return (
    <div className="flex flex-col gap-5 p-6">
      <PageHeader title="סטטוס אירועים" owner="צוות A">
        {unseen > 0 && (
          <span className="rounded-md bg-sky-wash px-3 py-1.5 text-sm text-sky-ink">
            <Num>{unseen}</Num> עדכונים חיצוניים שלא נצפו
          </span>
        )}
      </PageHeader>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Panel title="אירועים פתוחים לפי סיכון">
          {open.length === 0 ? (
            <EmptyState>אין אירועים פתוחים</EmptyState>
          ) : (
            <ul>
              {open.map((i) => (
                <li key={i.id} className="border-b border-line last:border-b-0">
                  <Link to={incidentPath(i.id)} className="flex flex-col gap-1.5 px-4 py-3 transition-colors hover:bg-sunken">
                    <span className="flex items-center justify-between gap-3">
                      <span className="font-medium text-ink">{i.title_he}</span>
                      <RiskScore score={i.risk_score} />
                    </span>
                    <span className="flex flex-wrap gap-x-4 text-xs text-ink-3">
                      <span>{i.domains.map((d) => DOMAIN_HE[d]).join(", ")}</span>
                      <span>{INCIDENT_STATUS_HE[i.status]}</span>
                      <span>{formatRelative(i.created_at, now)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="מפת העיר" className="h-[32rem]" bodyClassName="overflow-hidden rounded-b-lg">
          {city && <StatusMap city={city} nodes={serviceNodes} incidents={open} />}
        </Panel>
      </div>
    </div>
  );
}

import clsx from "clsx";
import { ChevronDown } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { INCIDENT_STATUS_HE, type Incident, type ServiceNode } from "@ccc/shared";
import { incidentPath } from "../../app/nav.ts";
import { useCityStore } from "../../app/store.ts";
import { EmptyState, RiskScore, ServiceStatusMark } from "../../app/ui.tsx";
import { Num } from "../../lib/format.tsx";

const NO_SERVICE = "__none__";

interface Row {
  key: string;
  node: ServiceNode | null;
  incidents: Incident[];
}

/** Window 1 ("/incident"): each city service and how many OPEN incidents affect it. */
export function ServicesOverview() {
  const { incidents, serviceNodes, status } = useCityStore();
  const [expanded, setExpanded] = useState<string | null>(null);

  const open = useMemo(() => incidents.filter((i) => i.status !== "RESOLVED"), [incidents]);

  const rows = useMemo<Row[]>(() => {
    const byKey = new Map<string, Incident[]>();
    for (const i of open) {
      const keys = i.affected_service_keys.length ? i.affected_service_keys : [NO_SERVICE];
      for (const k of keys) byKey.set(k, [...(byKey.get(k) ?? []), i]);
    }
    const sortIncidents = (list: Incident[]) => [...list].sort((a, b) => (b.risk_score ?? -1) - (a.risk_score ?? -1));
    const nodeRows: Row[] = serviceNodes.map((n) => ({ key: n.key, node: n, incidents: sortIncidents(byKey.get(n.key) ?? []) }));
    nodeRows.sort((a, b) => b.incidents.length - a.incidents.length || b.node!.criticality - a.node!.criticality || a.node!.name_he.localeCompare(b.node!.name_he, "he"));
    // Keys that are not (or no longer) service nodes still count, so no incident disappears.
    const known = new Set(serviceNodes.map((n) => n.key));
    const extra: Row[] = [...byKey.entries()].filter(([k]) => !known.has(k)).map(([k, list]) => ({ key: k, node: null, incidents: sortIncidents(list) }));
    return [...nodeRows, ...extra];
  }, [open, serviceNodes]);

  const affected = rows.filter((r) => r.node && r.incidents.length > 0).length;

  return (
    <div className="flex flex-col gap-4 p-3 sm:gap-5 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">טיפול באירועים</h1>
          <p className="mt-0.5 text-sm text-ink-2">
            <Num>{open.length}</Num> אירועים פתוחים · <Num>{affected}</Num> שירותים מושפעים
          </p>
        </div>
      </div>

      <section className="rounded-lg border border-line bg-surface" aria-labelledby="services-title">
        <h2 id="services-title" className="sr-only">
          שירותים ומספר האירועים הפתוחים בכל אחד
        </h2>
        {status !== "live" && rows.length === 0 ? (
          <EmptyState>טוען…</EmptyState>
        ) : rows.length === 0 ? (
          <EmptyState>לא הוגדרו שירותים לעיר</EmptyState>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-xs text-ink-3">
                <th scope="col" className="px-3 py-2.5 text-start font-normal sm:px-4">
                  שירות מושפע
                </th>
                <th scope="col" className="w-24 px-3 py-2.5 text-start font-normal sm:w-40 sm:px-4">
                  אירועים פתוחים
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <ServiceRow key={row.key} row={row} open={expanded === row.key} onToggle={() => setExpanded((k) => (k === row.key ? null : row.key))} />
              ))}
            </tbody>
          </table>
        )}
      </section>
      <p className="text-xs text-ink-3">אירוע שפוגע בכמה שירותים נספר בכל אחד מהם, לכן סכום העמודה יכול להיות גדול ממספר האירועים.</p>
    </div>
  );
}

function ServiceRow({ row, open, onToggle }: { row: Row; open: boolean; onToggle: () => void }) {
  const count = row.incidents.length;
  const name = row.node?.name_he ?? (row.key === NO_SERVICE ? "ללא שירות משויך" : row.key);
  const panelId = `svc-${row.key}`;
  return (
    <>
      <tr className={clsx("border-b border-line last:border-b-0", count === 0 && "text-ink-3")}>
        <td className="px-3 py-2.5 sm:px-4">
          <button
            type="button"
            onClick={onToggle}
            disabled={count === 0}
            aria-expanded={open}
            aria-controls={panelId}
            className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-start disabled:cursor-default"
          >
            <ChevronDown aria-hidden className={clsx("size-4 shrink-0 text-ink-3 transition-transform", open && "rotate-180", count === 0 && "invisible")} />
            <span className={clsx("font-medium", count > 0 ? "text-ink" : "text-ink-3")}>{name}</span>
            {row.node && <ServiceStatusMark status={row.node.status} />}
          </button>
        </td>
        <td className="px-3 py-2.5 sm:px-4">
          <Num className={clsx("text-base", count > 0 ? "font-semibold text-ink" : "text-ink-3")}>{count}</Num>
        </td>
      </tr>
      {open && count > 0 && (
        <tr id={panelId} className="border-b border-line bg-sunken/60">
          <td colSpan={2} className="px-2 py-2 sm:px-4">
            <ul className="flex flex-col">
              {row.incidents.map((i) => (
                <li key={i.id}>
                  <Link to={incidentPath(i.id)} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md px-3 py-2 hover:bg-surface">
                    <span className="min-w-0 flex-1 basis-48 font-medium text-ink [overflow-wrap:anywhere]">{i.title_he}</span>
                    <span className="text-xs text-ink-2">{INCIDENT_STATUS_HE[i.status]}</span>
                    <RiskScore score={i.risk_score} />
                  </Link>
                </li>
              ))}
            </ul>
          </td>
        </tr>
      )}
    </>
  );
}

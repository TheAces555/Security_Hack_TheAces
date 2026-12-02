import clsx from "clsx";
import { ArrowDownUp, ChevronDown, ChevronLeft, ChevronUp, ChevronsUpDown, Search } from "lucide-react";
import { useEffect, useId, useMemo, useState, type MouseEvent } from "react";
import { Link } from "react-router";
import { HANDLING_STATUSES, INCIDENT_STATUS_HE, RISK_LEVEL_HE, handlingStatus, type HandlingStatus, directRiskServiceKeys, type Incident, type IncidentRiskResult, type IncidentStatus } from "@ccc/shared";
import { incidentPath } from "../../app/nav.ts";
import { useCityStore } from "../../app/store.ts";
import { EmptyState, RiskGlyph, formatRiskValue } from "../../app/ui.tsx";
import { Num, formatDateTime, formatRelative } from "../../lib/format.tsx";
import { IncidentMetrics, computeIncidentCounts } from "./IncidentMetrics.tsx";
import { RISK_TONE, fieldSm } from "./styles.ts";

type SortKey = "title" | "services" | "risk" | "status" | "created" | "updated";
type SortDir = "asc" | "desc";
interface SortState {
  key: SortKey;
  dir: SortDir;
}
type StatusFilter = "open" | "all" | HandlingStatus;

/** The direction each column starts in when picked: worst, newest and most-affected first. */
const FIRST_DIR: Record<SortKey, SortDir> = { title: "asc", services: "desc", risk: "desc", status: "asc", created: "desc", updated: "desc" };
const DEFAULT_SORT: SortState = { key: "risk", dir: "desc" };

/** Sort menu labels, including keys whose columns now live in the expanded row. */
const SORT_LABEL: Record<SortKey, string> = { risk: "סיכון", updated: "עדכון אחרון", created: "מועד קבלה", services: "שירותים מושפעים", status: "סטטוס", title: "שם האירוע" };

const he = new Intl.Collator("he", { sensitivity: "base", numeric: true });

interface Row {
  incident: Incident;
  services: string[]; // Hebrew service names
  risk: IncidentRiskResult | undefined;
  riskOrder: number;
}

/** Ascending comparators. An unknown risk score sorts as the lowest. */
const COMPARE: Record<SortKey, (a: Row, b: Row) => number> = {
  title: (a, b) => he.compare(a.incident.title_he, b.incident.title_he),
  services: (a, b) => a.services.length - b.services.length || he.compare(a.services.join(","), b.services.join(",")),
  risk: (a, b) => b.riskOrder - a.riskOrder,
  status: (a, b) => HANDLING_STATUSES.indexOf(handlingStatus(a.incident.status)) - HANDLING_STATUSES.indexOf(handlingStatus(b.incident.status)),
  created: (a, b) => a.incident.created_at.localeCompare(b.incident.created_at),
  updated: (a, b) => a.incident.updated_at.localeCompare(b.incident.updated_at),
};

function sortRows(rows: Row[], { key, dir }: SortState): Row[] {
  const sign = dir === "asc" ? 1 : -1;
  // Ties: most recently updated first, then id, so the order never jumps.
  return [...rows].sort((a, b) => sign * COMPARE[key](a, b) || b.incident.updated_at.localeCompare(a.incident.updated_at) || a.incident.id.localeCompare(b.incident.id));
}

/** Re-renders every 30 s so relative times stay fresh, on the (possibly simulated) city clock. */
function useCityNow(): Date {
  const offset = useCityStore((s) => s.clockOffsetMs);
  const [tick, setTick] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setTick(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  return new Date(tick + offset);
}

/** Window 1 ("/incident"): every incident in one compact, sortable table. */
export function IncidentsTable() {
  const { incidents, serviceNodes, status, risk: evaluation, riskByIncident } = useCityStore();
  const now = useCityNow();
  const [sort, setSort] = useState<SortState>(DEFAULT_SORT);
  const [filter, setFilter] = useState<StatusFilter>("open");
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const searchId = useId();
  const filterId = useId();
  const sortId = useId();

  const serviceName = useMemo(() => new Map(serviceNodes.map((n) => [n.key, n.name_he])), [serviceNodes]);
  const open = useMemo(() => incidents.filter((i) => i.status !== "RESOLVED"), [incidents]);
  const counts = computeIncidentCounts(incidents, now);
  const affected = useMemo(() => new Set(open.flatMap((i) => directRiskServiceKeys(riskByIncident.get(i.id)))).size, [open, riskByIncident]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const order = new Map((evaluation ? [...evaluation.active, ...evaluation.closed] : []).map(({ incidentId }, index) => [incidentId, index]));
    const list: Row[] = incidents
      .filter((i) => (filter === "all" ? true : filter === "open" ? i.status !== "RESOLVED" : handlingStatus(i.status) === filter))
      .map((i) => {
        const risk = riskByIncident.get(i.id);
        return { incident: i, risk, riskOrder: order.get(i.id) ?? Number.MAX_SAFE_INTEGER, services: directRiskServiceKeys(risk).map((k) => serviceName.get(k) ?? k) };
      })
      .filter((r) => !q || [r.incident.title_he, ...r.services].join(" ").toLowerCase().includes(q));
    return sortRows(list, sort);
  }, [incidents, filter, query, serviceName, sort, riskByIncident, evaluation]);

  /** Clicking the active column flips it; another column starts in its natural direction. */
  const sortBy = (key: SortKey) => setSort((cur) => (cur.key === key ? { key, dir: cur.dir === "asc" ? "desc" : "asc" } : { key, dir: FIRST_DIR[key] }));
  const header = (key: SortKey, label: string, className?: string) => <SortHeader label={label} sortKey={key} sort={sort} onSort={sortBy} className={className} />;
  const isFiltered = filter !== "open" || query.trim() !== "";

  return (
    // Table on the start side (right in RTL), sized to its content; metrics on the end side (left).
    <div className="flex flex-col gap-6 p-3 sm:p-6 lg:flex-row lg:items-start lg:justify-between">
      <div className="flex w-full flex-col gap-3 sm:w-fit sm:max-w-full">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-ink">טיפול באירועים</h1>
            <p className="mt-0.5 text-sm text-ink-2">
              <Num>{open.length}</Num> אירועים פתוחים · <Num>{affected}</Num> שירותים מושפעים
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <label htmlFor={searchId} className="sr-only">
                חיפוש לפי שם אירוע או שירות
              </label>
              <Search aria-hidden className="pointer-events-none absolute start-2 top-1/2 size-3.5 -translate-y-1/2 text-ink-3" />
              <input id={searchId} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="חיפוש" className={clsx(fieldSm, "w-28 ps-7 sm:w-36")} />
            </div>
            <label htmlFor={filterId} className="sr-only">
              סינון לפי סטטוס
            </label>
            <select id={filterId} value={filter} onChange={(e) => setFilter(e.target.value as StatusFilter)} className={fieldSm}>
              <option value="open">פתוחים</option>
              {HANDLING_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {INCIDENT_STATUS_HE[s]}
                </option>
              ))}
              <option value="all">כל האירועים</option>
            </select>
            <div className="flex items-center">
              <label htmlFor={sortId} className="sr-only">
                מיון לפי
              </label>
              <select
                id={sortId}
                value={sort.key}
                onChange={(e) => {
                  const key = e.target.value as SortKey;
                  setSort({ key, dir: FIRST_DIR[key] });
                }}
                className={clsx(fieldSm, "rounded-e-none")}
              >
                {(Object.keys(SORT_LABEL) as SortKey[]).map((k) => (
                  <option key={k} value={k}>
                    מיון: {SORT_LABEL[k]}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => sortBy(sort.key)}
                aria-label={`כיוון המיון: ${sort.dir === "asc" ? "עולה" : "יורד"}. לחיצה להפיכה`}
                title="הפיכת כיוון המיון"
                className={clsx(fieldSm, "-ms-px grid place-items-center rounded-s-none px-2 text-ink-3 hover:text-ink")}
              >
                <ArrowDownUp aria-hidden className="size-3.5" />
              </button>
            </div>
            {(isFiltered || sort.key !== DEFAULT_SORT.key || sort.dir !== DEFAULT_SORT.dir) && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setFilter("open");
                  setSort(DEFAULT_SORT);
                }}
                className="h-8 rounded-lg px-2 text-xs font-medium text-green-ink underline-offset-4 hover:underline"
              >
                איפוס
              </button>
            )}
          </div>
        </div>

        <section className="max-w-full overflow-hidden rounded-lg border border-line bg-surface" aria-labelledby="incidents-title">
          <h2 id="incidents-title" className="sr-only">
            טבלת האירועים
          </h2>
          {status !== "live" && incidents.length === 0 ? (
            <EmptyState>טוען…</EmptyState>
          ) : (
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-labelledby="incidents-title">
              {/* Phones: every incident becomes a card (title, services, risk + button); sorting stays in the "מיון" select. */}
              <table className="w-full text-sm max-sm:block">
                <thead className="max-sm:hidden">
                  <tr className="border-b border-line text-xs text-ink-3">
                    {header("title", "אירוע", "ps-3")}
                    {header("services", "שירותים מושפעים")}
                    {header("risk", "סיכון")}
                    <th scope="col">
                      <span className="sr-only">פעולות</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="max-sm:block">
                  {rows.length === 0 && (
                    <tr className="max-sm:block">
                      <td colSpan={4} className="px-4 py-8 text-center text-sm text-ink-3 max-sm:block">
                        {isFiltered ? "לא נמצאו אירועים התואמים לסינון" : "אין אירועים פתוחים"}
                      </td>
                    </tr>
                  )}
                  {rows.map((r) => (
                    <IncidentRow
                      key={r.incident.id}
                      row={r}
                      now={now}
                      open={expanded === r.incident.id}
                      onToggle={() => setExpanded((id) => (id === r.incident.id ? null : r.incident.id))}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
      {/* Grows into the free space beside the table (min 18rem, max 36rem), so the gap stays small. */}
      <div className="w-full lg:sticky lg:top-6 lg:min-w-72 lg:max-w-xl lg:flex-1">
        <IncidentMetrics counts={counts} />
      </div>
    </div>
  );
}

function IncidentRow({ row: { incident: i, services, risk }, now, open, onToggle }: { row: Row; now: Date; open: boolean; onToggle: () => void }) {
  const band = risk?.band ?? "unknown";
  const score = risk?.score ?? null;
  const tone = RISK_TONE[band];
  const resolved = i.status === "RESOLVED";
  const panelId = `incident-details-${i.id}`;
  // The whole row toggles the details; links and buttons inside it keep their own action.
  const onRowClick = (e: MouseEvent<HTMLTableRowElement>) => {
    if (!(e.target as HTMLElement).closest("a, button")) onToggle();
  };
  return (
    <>
      <tr
        onClick={onRowClick}
        className={clsx(
          "cursor-pointer border-b border-line transition-colors",
          "max-sm:relative max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:items-center max-sm:py-1.5",
          resolved ? "text-ink-3 hover:bg-sunken" : tone.row,
        )}
      >
        <td className="relative py-1.5 ps-3 pe-2 max-sm:static max-sm:col-span-2 max-sm:py-0.5 sm:min-w-[12rem] sm:max-w-[26rem]">
          <span aria-hidden className={clsx("absolute inset-y-1.5 start-0 w-[3px] rounded-e-full", tone.bar)} />
          <span className="flex items-start gap-1.5">
            <button
              type="button"
              onClick={onToggle}
              aria-expanded={open}
              aria-controls={panelId}
              aria-label={`${open ? "הסתרת" : "הצגת"} פרטי האירוע: ${i.title_he}`}
              className="mt-0.5 grid size-5 shrink-0 place-items-center rounded text-ink-3 hover:text-ink"
            >
              <ChevronDown aria-hidden className={clsx("size-4 transition-transform", open && "rotate-180")} />
            </button>
            <Link to={incidentPath(i.id)} title={i.title_he} className={clsx("font-medium [overflow-wrap:anywhere] hover:underline underline-offset-4", resolved ? "text-ink-3" : "text-ink")}>
              {i.title_he}
            </Link>
          </span>
        </td>
        <td className="px-2 py-1.5 text-xs text-ink-2 max-sm:col-span-2 max-sm:py-0.5 max-sm:ps-9 sm:min-w-[8rem] sm:max-w-[20rem]">
          {services.length === 0 ? <span className="text-ink-3">—</span> : services.join(", ")}
        </td>
        <td className="whitespace-nowrap px-2 py-1.5 max-sm:ps-9">
          {score === null || band === "unknown" ? (
            <span className="text-xs text-ink-3">לא ידוע</span>
          ) : (
            <span className="inline-flex items-center gap-1.5" title={`סיכון ${RISK_LEVEL_HE[band]}`}>
              <RiskGlyph level={band} size="sm" />
              <Num className="font-semibold text-ink">{formatRiskValue(score)}</Num>
            </span>
          )}
        </td>
        <td className="whitespace-nowrap py-1.5 ps-2 pe-3 text-end">
          {/* A link styled as a button: it navigates, so it keeps link semantics (new tab, history). */}
          <Link
            to={incidentPath(i.id)}
            aria-label={`טיפול באירוע: ${i.title_he}`}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-line bg-surface px-2.5 text-xs font-medium text-ink shadow-sm transition-colors hover:border-green-ink/50 hover:text-green-ink focus-visible:outline-2 focus-visible:outline-green-ink"
          >
            טיפול באירוע
            {/* Points "forward" in reading direction under RTL */}
            <ChevronLeft aria-hidden className="size-3.5" />
          </Link>
        </td>
      </tr>
      {/*
        Always mounted so it can animate both ways. The row's height opens with the
        grid-rows 0fr→1fr technique (the one height animation an accordion is allowed),
        while the content fades and settles 4px down. Closed, it is inert: no focus, not read out.
      */}
      <tr id={panelId} aria-hidden={!open} inert={!open} className="bg-sunken/60 max-sm:block">
        <td colSpan={4} className="p-0 max-sm:block">
          <div
            className={clsx(
              "grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none",
              open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
            )}
          >
            <div className="min-h-0 overflow-hidden">
              <div
                className={clsx(
                  "border-b border-line px-3 py-2 ps-9 transition-[opacity,translate] duration-200 ease-out motion-reduce:translate-y-0",
                  open ? "translate-y-0 opacity-100" : "-translate-y-1 opacity-0",
                )}
              >
                  <dl className="flex flex-wrap items-baseline gap-x-6 gap-y-1 text-xs">
                    <div className="flex gap-1.5">
                      <dt className="text-ink-3">סטטוס:</dt>
                      <dd className="font-medium text-ink">{INCIDENT_STATUS_HE[i.status]}</dd>
                    </div>
                    <div className="flex gap-1.5">
                      <dt className="text-ink-3">התקבל:</dt>
                      <dd className="text-ink">
                        <Num>{formatDateTime(i.created_at)}</Num> <span className="text-ink-3">(<Num>{formatRelative(i.created_at, now)}</Num>)</span>
                      </dd>
                    </div>
                    <div className="flex gap-1.5">
                      <dt className="text-ink-3">עודכן:</dt>
                      <dd className="text-ink">
                        <Num>{formatDateTime(i.updated_at)}</Num> <span className="text-ink-3">(<Num>{formatRelative(i.updated_at, now)}</Num>)</span>
                      </dd>
                    </div>
                  </dl>
              </div>
            </div>
          </div>
        </td>
      </tr>
    </>
  );
}

/** A sortable column header; announces its state through aria-sort. */
function SortHeader({ label, sortKey, sort, onSort, className }: { label: string; sortKey: SortKey; sort: SortState; onSort: (k: SortKey) => void; className?: string }) {
  const active = sort.key === sortKey;
  const Icon = !active ? ChevronsUpDown : sort.dir === "asc" ? ChevronUp : ChevronDown;
  return (
    <th scope="col" aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"} className={clsx("py-1 px-1 text-start font-normal", className)}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        title={active ? "לחיצה להפיכת כיוון המיון" : `מיון לפי ${label}`}
        className={clsx("inline-flex items-center gap-1 rounded px-1 py-0.5 transition-colors hover:text-ink", active && "font-medium text-ink")}
      >
        {label}
        <Icon aria-hidden className={clsx("size-3", !active && "opacity-40")} />
      </button>
    </th>
  );
}

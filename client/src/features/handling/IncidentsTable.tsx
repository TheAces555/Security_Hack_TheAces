import clsx from "clsx";
import { ChevronDown, ChevronLeft, ChevronUp, ChevronsUpDown, Search } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import { Link } from "react-router";
import { INCIDENT_STATUSES, INCIDENT_STATUS_HE, RISK_LEVEL_HE, riskLevel, type Incident, type IncidentStatus } from "@ccc/shared";
import { incidentPath } from "../../app/nav.ts";
import { useCityStore } from "../../app/store.ts";
import { EmptyState, RiskGlyph } from "../../app/ui.tsx";
import { Num, formatDateTime, formatRelative } from "../../lib/format.tsx";
import { RISK_TONE, fieldSm } from "./styles.ts";

type SortKey = "title" | "services" | "risk" | "status" | "created" | "updated";
type SortDir = "asc" | "desc";
interface SortState {
  key: SortKey;
  dir: SortDir;
}
type StatusFilter = "open" | "all" | IncidentStatus;

/** The direction each column starts in when picked: worst, newest and most-affected first. */
const FIRST_DIR: Record<SortKey, SortDir> = { title: "asc", services: "desc", risk: "desc", status: "asc", created: "desc", updated: "desc" };
const DEFAULT_SORT: SortState = { key: "risk", dir: "desc" };

const he = new Intl.Collator("he", { sensitivity: "base", numeric: true });

interface Row {
  incident: Incident;
  services: string[]; // Hebrew service names
}

/** Ascending comparators. An unknown risk score sorts as the lowest. */
const COMPARE: Record<SortKey, (a: Row, b: Row) => number> = {
  title: (a, b) => he.compare(a.incident.title_he, b.incident.title_he),
  services: (a, b) => a.services.length - b.services.length || he.compare(a.services.join(","), b.services.join(",")),
  risk: (a, b) => (a.incident.risk_score ?? -1) - (b.incident.risk_score ?? -1),
  status: (a, b) => INCIDENT_STATUSES.indexOf(a.incident.status) - INCIDENT_STATUSES.indexOf(b.incident.status),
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
  const { incidents, serviceNodes, status } = useCityStore();
  const now = useCityNow();
  const [sort, setSort] = useState<SortState>(DEFAULT_SORT);
  const [filter, setFilter] = useState<StatusFilter>("open");
  const [query, setQuery] = useState("");
  const searchId = useId();
  const filterId = useId();

  const serviceName = useMemo(() => new Map(serviceNodes.map((n) => [n.key, n.name_he])), [serviceNodes]);
  const open = useMemo(() => incidents.filter((i) => i.status !== "RESOLVED"), [incidents]);
  const affected = useMemo(() => new Set(open.flatMap((i) => i.affected_service_keys)).size, [open]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list: Row[] = incidents
      .filter((i) => (filter === "all" ? true : filter === "open" ? i.status !== "RESOLVED" : i.status === filter))
      .map((i) => ({ incident: i, services: i.affected_service_keys.map((k) => serviceName.get(k) ?? k) }))
      .filter((r) => !q || [r.incident.title_he, ...r.services].join(" ").toLowerCase().includes(q));
    return sortRows(list, sort);
  }, [incidents, filter, query, serviceName, sort]);

  /** Clicking the active column flips it; another column starts in its natural direction. */
  const sortBy = (key: SortKey) => setSort((cur) => (cur.key === key ? { key, dir: cur.dir === "asc" ? "desc" : "asc" } : { key, dir: FIRST_DIR[key] }));
  const header = (key: SortKey, label: string, className?: string) => <SortHeader label={label} sortKey={key} sort={sort} onSort={sortBy} className={className} />;
  const isFiltered = filter !== "open" || query.trim() !== "";

  return (
    // Half the page width on large screens, centered; full width where half would be too cramped.
    <div className="mx-auto flex w-full flex-col gap-3 p-3 sm:p-6 lg:w-1/2">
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
            <input id={searchId} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="חיפוש" className={clsx(fieldSm, "w-36 ps-7")} />
          </div>
          <label htmlFor={filterId} className="sr-only">
            סינון לפי סטטוס
          </label>
          <select id={filterId} value={filter} onChange={(e) => setFilter(e.target.value as StatusFilter)} className={fieldSm}>
            <option value="open">פתוחים</option>
            {INCIDENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {INCIDENT_STATUS_HE[s]}
              </option>
            ))}
            <option value="all">כל האירועים</option>
          </select>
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

      <section className="overflow-hidden rounded-lg border border-line bg-surface" aria-labelledby="incidents-title">
        <h2 id="incidents-title" className="sr-only">
          טבלת האירועים
        </h2>
        {status !== "live" && incidents.length === 0 ? (
          <EmptyState>טוען…</EmptyState>
        ) : (
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-labelledby="incidents-title">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b border-line text-xs text-ink-3">
                  {header("title", "אירוע", "ps-3")}
                  {header("services", "שירותים מושפעים")}
                  {header("risk", "סיכון")}
                  {header("status", "סטטוס")}
                  {header("created", "התקבל")}
                  {header("updated", "עודכן")}
                  <th scope="col" className="w-8">
                    <span className="sr-only">פתיחה</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-sm text-ink-3">
                      {isFiltered ? "לא נמצאו אירועים התואמים לסינון" : "אין אירועים פתוחים"}
                    </td>
                  </tr>
                )}
                {rows.map((r) => (
                  <IncidentRow key={r.incident.id} row={r} now={now} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

/** How many service names to show before collapsing the rest into "+N". */
const SERVICES_SHOWN = 2;

function IncidentRow({ row: { incident: i, services }, now }: { row: Row; now: Date }) {
  const tone = RISK_TONE[riskLevel(i.risk_score)];
  const resolved = i.status === "RESOLVED";
  const extra = services.length - SERVICES_SHOWN;
  return (
    <tr className={clsx("border-b border-line last:border-b-0 transition-colors", resolved ? "text-ink-3 hover:bg-sunken" : tone.row)}>
      <td className="relative max-w-[14rem] py-1.5 ps-3 pe-2">
        <span aria-hidden className={clsx("absolute inset-y-1.5 start-0 w-[3px] rounded-e-full", tone.bar)} />
        <Link to={incidentPath(i.id)} title={i.title_he} className={clsx("block truncate font-medium hover:underline underline-offset-4", resolved ? "text-ink-3" : "text-ink")}>
          {i.title_he}
        </Link>
      </td>
      <td className="max-w-[10rem] px-2 py-1.5 text-xs text-ink-2" title={services.join(", ") || undefined}>
        {services.length === 0 ? (
          <span className="text-ink-3">—</span>
        ) : (
          <span className="flex items-center gap-1.5">
            <span className="truncate">{services.slice(0, SERVICES_SHOWN).join(", ")}</span>
            {extra > 0 && (
              <span className="shrink-0 rounded bg-sunken px-1 text-[11px] text-ink-2">
                <span className="sr-only">ועוד </span>+<Num>{extra}</Num>
                <span className="sr-only">: {services.slice(SERVICES_SHOWN).join(", ")}</span>
              </span>
            )}
          </span>
        )}
      </td>
      <td className="whitespace-nowrap px-2 py-1.5">
        {i.risk_score === null ? (
          <span className="text-xs text-ink-3">לא ידוע</span>
        ) : (
          <span className="inline-flex items-center gap-1.5" title={`סיכון ${RISK_LEVEL_HE[riskLevel(i.risk_score)]}`}>
            <RiskGlyph score={i.risk_score} size="sm" />
            <Num className="font-semibold text-ink">{i.risk_score}</Num>
          </span>
        )}
      </td>
      <td className="whitespace-nowrap px-2 py-1.5 text-xs text-ink-2">{INCIDENT_STATUS_HE[i.status]}</td>
      <td className="whitespace-nowrap px-2 py-1.5 text-xs text-ink-2" title={formatDateTime(i.created_at)}>
        <Num>{formatRelative(i.created_at, now)}</Num>
      </td>
      <td className="whitespace-nowrap px-2 py-1.5 text-xs text-ink-2" title={formatDateTime(i.updated_at)}>
        <Num>{formatRelative(i.updated_at, now)}</Num>
      </td>
      <td className="py-1.5 pe-2">
        <Link
          to={incidentPath(i.id)}
          aria-label={`פתיחת האירוע: ${i.title_he}`}
          className="grid size-7 place-items-center rounded-md text-ink-3 transition-colors hover:bg-surface hover:text-ink"
        >
          {/* Points "forward" in reading direction under RTL */}
          <ChevronLeft aria-hidden className="size-4" />
        </Link>
      </td>
    </tr>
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

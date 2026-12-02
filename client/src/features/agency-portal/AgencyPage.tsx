/**
 * Agency portal (/agency). OWNER: Team A.
 * A compact view of what this agency reported in the last day, across all cities.
 * Reporting opens from the floating button and uses the same form as the city screen (with voice dictation).
 * The side column maps the agency's located reports.
 * The server re-checks everything: the city list here is only a convenience.
 */
import clsx from "clsx";
import { Plus, X } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { AGENCY_BOARD_HOURS, HANDLING_STATES, HANDLING_STATE_HE, REPORTED_SEVERITY_HE, type AgencyBoard, type AgencyBoardItem, type AgencyCityOption, type AgencyReportSubmission, type HandlingState } from "@ccc/shared";
import { toast } from "../../app/toast.tsx";
import { EmptyState, Panel } from "../../app/ui.tsx";
import { api } from "../../lib/api.ts";
import { Num, formatDateTime } from "../../lib/format.tsx";
import { AddEventModal, type EventFormValues } from "../status/components/AddEventModal.tsx";
import { REPORTED_SEVERITY_TONE, SEVERITY_META } from "../status/constants.ts";
import { toReportPayload } from "../status/data/live.ts";
import "../status/status.css";
import { formatDuration } from "../status/utils/summary.ts";
import { HourlyChart } from "./HourlyChart.tsx";
import { ReportsMap } from "./ReportsMap.tsx";
import { byCity, perHour, sortItems, summarize, type CityRow } from "./stats.ts";

const POLL_MS = 10_000;

/** "older" is not a handling state: events from before the window that are still open. */
type Tab = HandlingState | "older";
const TAB_LABEL: Record<Tab, string> = { ...HANDLING_STATE_HE, older: `פתוחים מעל ${AGENCY_BOARD_HOURS} שעות` };
const TABS: Tab[] = [...HANDLING_STATES, "older"];
const EMPTY_TAB: Record<Tab, string> = {
  untreated: "אין אירועים שממתינים לטיפול",
  in_progress: "אין אירועים בטיפול",
  handled: "עדיין לא טופלו אירועים",
  older: "אין אירועים ישנים שנשארו פתוחים",
};

const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

export function AgencyPage() {
  const [board, setBoard] = useState<AgencyBoard | null>(null);
  const [cities, setCities] = useState<AgencyCityOption[] | null>(null);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [citiesError, setCitiesError] = useState<string | null>(null);
  const [cityFilter, setCityFilter] = useState("");
  const [reporting, setReporting] = useState(false);
  const [targetCity, setTargetCity] = useState("");
  const [tab, setTab] = useState<Tab>("untreated");

  const loadBoard = useCallback(async () => {
    try {
      setBoard(await api.get<AgencyBoard>("/v1/agency/board"));
      setBoardError(null);
    } catch (e) {
      // The last good board stays on screen.
      setBoardError(errorText(e, "טעינת האירועים נכשלה"));
    }
  }, []);

  useEffect(() => {
    void loadBoard();
    const timer = setInterval(() => void loadBoard(), POLL_MS);
    return () => clearInterval(timer);
  }, [loadBoard]);

  const loadCities = useCallback(async () => {
    try {
      setCities(await api.get<AgencyCityOption[]>("/v1/cities"));
      setCitiesError(null);
    } catch (e) {
      setCitiesError(errorText(e, "טעינת הערים נכשלה"));
    }
  }, []);
  useEffect(() => void loadCities(), [loadCities]);

  function openForm() {
    // Authorisations can change while the page is open.
    void loadCities();
    if (cities && cities.length === 0) {
      toast("הגוף עדיין לא מורשה לדווח לאף עיר. פנו למנהל המערכת", { tone: "error" });
      return;
    }
    setTargetCity(cities?.length === 1 ? cities[0]!.cityCode : "");
    setReporting(true);
  }

  async function submit(values: EventFormValues) {
    const city = cities?.find((c) => c.cityCode === targetCity);
    if (!city) return;
    try {
      const body: AgencyReportSubmission = { cityCode: city.cityCode, report: toReportPayload(values) };
      await api.post<{ reportId: string }>("/v1/reports", body);
    } catch (e) {
      // The form stays open with everything that was typed.
      toast(errorText(e, "שליחת הדיווח נכשלה"), { tone: "error" });
      return;
    }
    setReporting(false);
    toast(`הדיווח נשלח לעיריית ${city.nameHe}`, { tone: "success" });
    await loadBoard();
  }

  const items = board?.items ?? [];
  const olderOpen = board?.olderOpen ?? [];
  const cityRows = byCity(items);
  const knownCities = new Map([...items, ...olderOpen].map((i) => [i.cityCode, i.cityNameHe]));
  // A filtered city can drop off the board; the filter then falls back to all cities.
  const activeCity = knownCities.has(cityFilter) ? cityFilter : "";
  const inCity = (list: AgencyBoardItem[]) => (activeCity ? list.filter((i) => i.cityCode === activeCity) : list);
  const shown = inCity(items);
  const shownOlder = inCity(olderOpen);
  const summary = summarize(shown);
  const lists: Record<Tab, AgencyBoardItem[]> = {
    untreated: shown.filter((i) => i.state === "untreated"),
    in_progress: shown.filter((i) => i.state === "in_progress"),
    handled: shown.filter((i) => i.state === "handled"),
    older: shownOlder,
  };
  const error = boardError ?? citiesError;

  const metrics: { label: string; value: ReactNode; tone?: string }[] = [
    { label: "דיווחים", value: <Num>{shown.length}</Num> },
    { label: HANDLING_STATE_HE.untreated, value: <Num>{summary.counts.untreated}</Num>, tone: summary.counts.untreated ? "text-alert" : undefined },
    { label: "טרם נצפו בעירייה", value: <Num>{summary.unseen}</Num>, tone: summary.unseen ? "text-alert" : undefined },
    { label: HANDLING_STATE_HE.in_progress, value: <Num>{summary.counts.in_progress}</Num> },
    { label: HANDLING_STATE_HE.handled, value: <Num>{summary.counts.handled}</Num>, tone: summary.counts.handled ? "text-green-ink" : undefined },
    { label: "זמן טיפול ממוצע", value: summary.averageMs === null ? <span className="text-sm font-normal text-ink-3">אין עדיין</span> : <bdi>{formatDuration(summary.averageMs)}</bdi> },
  ];

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 pt-4 pb-24 sm:px-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h1 className="text-base font-semibold">
          <Num>{AGENCY_BOARD_HOURS}</Num> השעות האחרונות
        </h1>
        {activeCity && (
          <button type="button" onClick={() => setCityFilter("")} className="inline-flex h-7 items-center gap-1.5 rounded-md bg-ink px-2.5 text-xs text-paper">
            {knownCities.get(activeCity)}
            <X aria-hidden className="size-3.5" />
            <span className="sr-only">ביטול הסינון</span>
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="text-sm text-status-down">
          {error}
        </p>
      )}

      {!board ? (
        !boardError && <p className="text-sm text-ink-3">טוען…</p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3 lg:grid-cols-6">
            {metrics.map((m) => (
              <div key={m.label} className="flex flex-col-reverse justify-end gap-1 bg-surface px-3 py-2.5">
                <dt className="text-xs text-ink-3">{m.label}</dt>
                <dd className={clsx("text-xl leading-7 font-semibold", m.tone)}>{m.value}</dd>
              </div>
            ))}
          </dl>

          <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)]">
            <Panel>
              <div role="group" aria-label="סינון לפי מצב טיפול" className="flex flex-wrap gap-x-1 border-b border-line px-2">
                {TABS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={tab === t}
                    onClick={() => setTab(t)}
                    className={clsx("-mb-px inline-flex h-10 items-center gap-1.5 border-b-2 px-2.5 text-sm", tab === t ? "border-ink font-semibold text-ink" : "border-transparent text-ink-3 hover:text-ink")}
                  >
                    {TAB_LABEL[t]}
                    <Num className={clsx("text-xs", t === "older" && lists.older.length > 0 && "font-semibold text-alert")}>{lists[t].length}</Num>
                  </button>
                ))}
              </div>
              <EventTable tab={tab} items={sortItems(lists[tab])} now={new Date(board.generated_at)} />
            </Panel>

            <div className="flex min-w-0 flex-col gap-3">
              {/* The map follows the city filter; with no filter it shows the first authorised city. */}
              <Panel title="מפת דיווחים" bodyClassName="overflow-hidden rounded-b-lg">
                <ReportsMap city={cities?.find((c) => c.cityCode === activeCity) ?? cities?.[0] ?? null} reloadKey={board.generated_at} />
              </Panel>
              <Panel title="לפי עיר">
                <CityTable rows={cityRows} selected={activeCity} onSelect={(code) => setCityFilter(code === activeCity ? "" : code)} />
              </Panel>
              <Panel title="דיווחים לפי שעה">
                <HourlyChart buckets={perHour(shown, new Date(board.generated_at), AGENCY_BOARD_HOURS)} />
              </Panel>
            </div>
          </div>
        </>
      )}

      <button
        type="button"
        onClick={openForm}
        disabled={!cities}
        aria-label="הוספת אירוע"
        title="הוספת אירוע"
        className="fixed end-5 bottom-5 z-40 grid size-12 place-items-center rounded-full bg-ink text-paper shadow-[0_8px_24px_rgb(38_51_45/0.35)] transition-colors hover:bg-ink-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-ink disabled:opacity-50"
      >
        <Plus aria-hidden className="size-6" />
      </button>

      {reporting && cities && (
        <div dir="rtl" lang="he" className="status-root">
          <AddEventModal
            citySelect={{ options: cities.map((c) => ({ code: c.cityCode, name: c.nameHe })), value: targetCity, onChange: setTargetCity }}
            serviceOptions={(cities.find((c) => c.cityCode === targetCity)?.services ?? []).map((s) => ({ key: s.key, name: s.nameHe }))}
            cityCenter={cities.find((c) => c.cityCode === targetCity)?.center ?? null}
            onClose={() => setReporting(false)}
            onSubmit={submit}
          />
        </div>
      )}
    </div>
  );
}

const th = "px-3 py-1.5 text-start font-normal whitespace-nowrap";
const td = "px-3 py-2 align-top";

function EventTable({ tab, items, now }: { tab: Tab; items: AgencyBoardItem[]; now: Date }) {
  if (items.length === 0) return <EmptyState>{EMPTY_TAB[tab]}</EmptyState>;
  const handled = tab === "handled";
  return (
    <div className="max-h-[calc(100dvh-19rem)] min-h-40 overflow-auto">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-surface text-xs text-ink-3 shadow-[0_1px_0_var(--color-line)]">
          <tr>
            <th className={th}>אירוע</th>
            <th className={th}>חומרה</th>
            <th className={th}>{handled ? "טופל תוך" : "ממתין"}</th>
            {!handled && <th className={clsx(th, "max-sm:hidden")}>בעירייה</th>}
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const severity = SEVERITY_META[item.reportedSeverity === null ? "unknown" : REPORTED_SEVERITY_TONE[item.reportedSeverity]];
            const Icon = severity.icon;
            const until = item.resolvedAt ? Date.parse(item.resolvedAt) : now.getTime();
            return (
              <tr key={item.id} className="border-b border-line last:border-b-0">
                <td className={clsx(td, "w-full sm:max-w-0")}>
                  {/* Title is user input: rendered as plain text. */}
                  <p className="line-clamp-2 font-medium break-words sm:line-clamp-1" title={item.titleHe}>
                    {item.titleHe}
                  </p>
                  <p className="text-xs text-ink-3">
                    {item.cityNameHe}, <Num>{formatDateTime(item.reportedAt)}</Num>
                  </p>
                  {/* On narrow screens the "בעירייה" column moves under the title. */}
                  {!handled && !item.seenByCity && <p className="text-xs font-semibold text-alert sm:hidden">טרם נצפה בעירייה</p>}
                </td>
                <td className={clsx(td, "whitespace-nowrap")}>
                  <span className={clsx("inline-flex items-center gap-1 text-xs font-medium", severity.ink)}>
                    <Icon aria-hidden className="size-3.5" />
                    {item.reportedSeverity === null ? severity.label : REPORTED_SEVERITY_HE[item.reportedSeverity]}
                  </span>
                </td>
                <td className={clsx(td, "text-xs whitespace-nowrap text-ink-2")}>
                  {handled && !item.resolvedAt ? "לא ידוע" : <bdi>{formatDuration(Math.max(0, until - Date.parse(item.reportedAt)))}</bdi>}
                </td>
                {!handled && (
                  <td className={clsx(td, "text-xs whitespace-nowrap max-sm:hidden", item.seenByCity ? "text-ink-3" : "font-semibold text-alert")}>{item.seenByCity ? "נצפה" : "טרם נצפה"}</td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function CityTable({ rows, selected, onSelect }: { rows: CityRow[]; selected: string; onSelect: (code: string) => void }) {
  if (rows.length === 0) return <EmptyState>אין דיווחים</EmptyState>;
  return (
    <div className="max-h-64 overflow-auto">
      <table className="w-full text-sm">
        <thead className="text-xs text-ink-3">
          <tr className="border-b border-line">
            <th className={th}>עיר</th>
            <th className={th}>פתוחים</th>
            <th className={th}>טופלו</th>
            <th className={th}>זמן ממוצע</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const open = r.counts.untreated + r.counts.in_progress;
            return (
              <tr key={r.code} className={clsx("border-b border-line last:border-b-0", r.code === selected && "bg-green-wash")}>
                <td className={td}>
                  <button type="button" aria-pressed={r.code === selected} onClick={() => onSelect(r.code)} className="text-start font-medium underline decoration-line-strong underline-offset-4 hover:decoration-ink">
                    {r.name}
                  </button>
                </td>
                <td className={td}>
                  <Num className={open ? undefined : "text-ink-3"}>{open}</Num>
                </td>
                <td className={td}>
                  <Num className={r.counts.handled ? undefined : "text-ink-3"}>{r.counts.handled}</Num>
                </td>
                <td className={clsx(td, "text-xs whitespace-nowrap text-ink-2")}>{r.averageMs === null ? <span className="text-ink-3">אין עדיין</span> : <bdi>{formatDuration(r.averageMs)}</bdi>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

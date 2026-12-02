/**
 * System-wide situation (/admin/situation). OWNER: foundation. Admin only, read only.
 * Data comes from the server (RLS gives the admin nothing directly) and is polled.
 */
import clsx from "clsx";
import { useCallback, useEffect, useState } from "react";
import {
  AGENCY_CATEGORY_HE,
  AGENCY_WINDOW_MINUTES,
  CITY_RANKING_SIZE,
  HANDLING_STATES,
  HANDLING_STATE_HE,
  INCIDENT_STATUS_HE,
  RECENT_WINDOW_HOURS,
  RISK_LEVEL_HE,
  riskLevel,
  type AdminIncidentRow,
  type AdminSituation,
  type HandlingState,
  type RiskLevel,
  type SituationAgency,
  type SituationCity,
} from "@ccc/shared";
import { Button, EmptyState, Panel, RiskScore } from "../../app/ui.tsx";
import { api } from "../../lib/api.ts";
import { Num, formatDateTime, formatTime } from "../../lib/format.tsx";
import { formatDuration } from "../status/utils/summary.ts";
import { CountryMap } from "./CountryMap.tsx";
import { inputCls } from "./form.tsx";

const POLL_MS = 10_000;
const LEVELS: RiskLevel[] = ["critical", "high", "medium", "low"];
const STATE_OF: Record<AdminIncidentRow["status"], HandlingState> = { OPEN: "untreated", IN_TREATMENT: "in_progress", CONTAINED: "in_progress", RESOLVED: "handled" };

type Selection = { kind: "city"; id: string } | { kind: "agency"; id: string } | null;

/** Polls a server resource; keeps the last good value when a refresh fails. */
function usePolled<T>(path: string | null) {
  const [state, setState] = useState<{ path: string | null; data: T | null; error: string | null }>({ path: null, data: null, error: null });
  const load = useCallback(async () => {
    if (!path) return;
    try {
      const data = await api.get<T>(path);
      setState({ path, data, error: null });
    } catch (e) {
      setState((s) => ({ path, data: s.path === path ? s.data : null, error: e instanceof Error ? e.message : "הטעינה נכשלה" }));
    }
  }, [path]);
  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(timer);
  }, [load]);
  const current = state.path === path;
  return { data: current ? state.data : null, error: current ? state.error : null };
}

export function SituationPage() {
  const { data, error } = usePolled<AdminSituation>("/admin/situation");
  const [selection, setSelection] = useState<Selection>(null);
  const toggle = (next: NonNullable<Selection>) => setSelection((s) => (s?.kind === next.kind && s.id === next.id ? null : next));

  if (!data) return <p className={clsx("p-6 text-sm", error ? "text-status-down" : "text-ink-3")}>{error ?? "טוען את תמונת המצב…"}</p>;

  const totals = [
    { label: "ערים", value: data.totals.cities },
    { label: "גופים פעילים", value: data.totals.active_agencies },
    { label: "אירועים פתוחים", value: data.totals.open_incidents },
    { label: "קריטיים פתוחים", value: data.totals.critical_open, alert: data.totals.critical_open > 0 },
    { label: "עדיין לא טופלו", value: data.totals.untreated, alert: data.totals.untreated > 0 },
  ];
  const selectedCity = selection?.kind === "city" ? data.cities.find((c) => c.id === selection.id) : undefined;
  const selectedAgency = selection?.kind === "agency" ? data.agencies.find((a) => a.id === selection.id) : undefined;
  const hotspots = data.cities.filter((c) => c.hotspot);

  return (
    <div className="mx-auto flex max-w-[1600px] flex-col gap-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">מצב כללי</h1>
          <p className="mt-0.5 text-sm text-ink-2">כל הערים והגופים במערכת, לצפייה בלבד</p>
        </div>
        <p className="text-xs text-ink-3">
          עודכן <Num>{formatTime(data.generated_at)}</Num>
        </p>
      </div>
      {error && (
        <p role="alert" className="text-sm text-status-down">
          הרענון נכשל, מוצגים הנתונים האחרונים: {error}
        </p>
      )}

      <dl className="grid grid-cols-2 overflow-hidden rounded-lg border border-line bg-surface sm:grid-cols-3 lg:grid-cols-5">
        {totals.map((t) => (
          <div key={t.label} className="border-b border-e border-line px-5 py-4 lg:border-b-0 lg:last:border-e-0">
            <dd className={clsx("text-2xl font-semibold leading-none", t.alert && "text-alert")}>
              <Num>{t.value}</Num>
            </dd>
            <dt className="mt-2 text-xs text-ink-3">{t.label}</dt>
          </div>
        ))}
      </dl>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Panel title="מפת הערים">
          <div className="h-[44rem] max-h-[80vh] bg-sunken">
            <CountryMap cities={data.cities} selectedId={selection?.kind === "city" ? selection.id : null} onSelect={(id) => toggle({ kind: "city", id })} />
          </div>
          <div className="flex flex-col gap-1.5 border-t border-line px-4 py-3 text-xs text-ink-2">
            <p className="flex flex-wrap items-center gap-x-5 gap-y-1">
              <span className="inline-flex items-center gap-2">
                <span aria-hidden className="size-3 rounded-full bg-alert ring-4 ring-alert/25" />
                מוקד פעילות
              </span>
              <span className="inline-flex items-center gap-2">
                <span aria-hidden className="size-3 rounded-full bg-green-ink" />
                עיר אחרת
              </span>
            </p>
            <p className="text-ink-3">
              המספר בעיגול הוא כמות האירועים שנפתחו ב-<Num>{RECENT_WINDOW_HOURS}</Num> השעות האחרונות. אדום: העיר עם הכי הרבה, או מעל הממוצע. המפה סכמטית.
            </p>
            <p role="status" className={hotspots.length ? "font-medium text-alert" : "text-ink-3"}>
              {hotspots.length ? `מוקדים עכשיו: ${hotspots.map((c) => `${c.name_he} (${c.recent_count})`).join(", ")}` : "לא נפתחו אירועים בשעות האחרונות"}
            </p>
          </div>
        </Panel>

        <div className="flex min-w-0 flex-col gap-5">
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-2">
            {[
              { title: "הכי הרבה אירועים", ids: data.most_incidents },
              { title: "הכי פחות אירועים", ids: data.fewest_incidents },
            ].map((ranking) => (
              <CityRanking
                key={ranking.title}
                title={ranking.title}
                cities={ranking.ids.flatMap((id) => data.cities.find((c) => c.id === id) ?? [])}
                selectedId={selection?.kind === "city" ? selection.id : null}
                onSelect={(id) => toggle({ kind: "city", id })}
              />
            ))}
          </div>
          {selectedCity && <IncidentList key={selectedCity.id} title={`אירועים ב${selectedCity.name_he} (${selectedCity.city_code})`} path={`/admin/incidents?cityId=${selectedCity.id}`} onClose={() => setSelection(null)} />}
          <AgenciesTable agencies={data.agencies} selectedId={selection?.kind === "agency" ? selection.id : null} onSelect={(id) => toggle({ kind: "agency", id })} />
          {selectedAgency && <IncidentList key={selectedAgency.id} title={`אירועים שדיווח ${selectedAgency.name_he}`} path={`/admin/incidents?agencyId=${selectedAgency.id}`} showCity onClose={() => setSelection(null)} />}
        </div>
      </div>
    </div>
  );
}

// Headers may wrap on phones so a 4-column table fits the screen without sideways scrolling.
const th = "px-2 py-2 text-start align-bottom font-normal sm:whitespace-nowrap sm:px-3";
const td = "px-2 py-2.5 sm:px-3";

function Count({ value, strong }: { value: number; strong?: boolean }) {
  return <Num className={value === 0 ? "text-ink-3" : strong ? "font-semibold text-alert" : "text-ink"}>{value}</Num>;
}

function NameButton({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-expanded={selected} onClick={onClick} className="text-start font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">
      {children}
    </button>
  );
}

/** "—" would not say why there is no number, so the empty case is spelled out. */
function HandlingTime({ ms }: { ms: number | null }) {
  return ms === null ? <span className="text-xs text-ink-3">אין עדיין</span> : <bdi className="whitespace-nowrap">{formatDuration(ms)}</bdi>;
}

function CityRanking({ title, cities, selectedId, onSelect }: { title: string; cities: SituationCity[]; selectedId: string | null; onSelect: (id: string) => void }) {
  return (
    <Panel title={title} bodyClassName="overflow-x-auto">
      {cities.length === 0 ? (
        <EmptyState>עדיין לא הוקמו ערים</EmptyState>
      ) : (
        <table className="w-full text-sm">
          <caption className="sr-only">
            {title}, עד {CITY_RANKING_SIZE} ערים
          </caption>
          <thead className="text-xs text-ink-3">
            <tr className="border-b border-line">
              <th className={th}>דירוג</th>
              <th className={th}>עיר</th>
              <th className={th}>אירועים</th>
              <th className={th}>זמן טיפול ממוצע</th>
            </tr>
          </thead>
          <tbody>
            {cities.map((c, index) => (
              <tr key={c.id} className={clsx("border-b border-line last:border-b-0", c.id === selectedId && "bg-green-wash")}>
                <td className={clsx(td, "text-ink-3")}>
                  <Num>{index + 1}</Num>
                </td>
                <td className={td}>
                  <NameButton selected={c.id === selectedId} onClick={() => onSelect(c.id)}>
                    {c.name_he}
                  </NameButton>
                  <p className="text-xs text-ink-3">
                    <Num className="font-mono">{c.city_code}</Num>
                  </p>
                </td>
                <td className={td}>
                  <Count value={c.incident_count} />
                </td>
                <td className={td}>
                  <HandlingTime ms={c.avg_handling_ms} />
                  {c.handled_count > 0 && (
                    <p className="text-xs text-ink-3">
                      טופלו: <Num>{c.handled_count}</Num>
                    </p>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}

function AgenciesTable({ agencies, selectedId, onSelect }: { agencies: SituationAgency[]; selectedId: string | null; onSelect: (id: string) => void }) {
  return (
    <Panel title="הגופים בשעה האחרונה" bodyClassName="overflow-x-auto">
      {agencies.length === 0 ? (
        <EmptyState>עדיין לא הוקמו גופים</EmptyState>
      ) : (
        <table className="w-full text-sm">
          <thead className="text-xs text-ink-3">
            <tr className="border-b border-line">
              <th className={th}>גוף</th>
              <th className={th}>אירועים שדווחו</th>
              <th className={th}>אירועים שטופלו</th>
              <th className={th}>זמן טיפול ממוצע</th>
            </tr>
          </thead>
          <tbody>
            {agencies.map((a) => (
              <tr key={a.id} className={clsx("border-b border-line last:border-b-0", a.id === selectedId && "bg-green-wash")}>
                <td className={td}>
                  <NameButton selected={a.id === selectedId} onClick={() => onSelect(a.id)}>
                    {a.name_he}
                  </NameButton>
                  <p className="text-xs text-ink-3">
                    <Num className="font-mono">{a.agency_code}</Num> {AGENCY_CATEGORY_HE[a.category]}
                    {!a.active && <span className="ms-2 text-status-down">מושבת</span>}
                  </p>
                </td>
                <td className={td}>
                  <Count value={a.reported_count} />
                </td>
                <td className={td}>
                  <Count value={a.handled_count} />
                </td>
                <td className={td}>
                  <HandlingTime ms={a.avg_handling_ms} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="border-t border-line px-3 py-2 text-xs text-ink-3">
        <Num>{AGENCY_WINDOW_MINUTES}</Num> הדקות האחרונות, בכל הערים. "טופלו" כולל אירועים שדווחו קודם ונסגרו בפרק הזמן הזה, והממוצע מחושב עליהם.
      </p>
    </Panel>
  );
}

function IncidentList({ title, path, showCity, onClose }: { title: string; path: string; showCity?: boolean; onClose: () => void }) {
  const { data, error } = usePolled<AdminIncidentRow[]>(path);
  const [level, setLevel] = useState<RiskLevel | "">("");
  const [handling, setHandling] = useState<HandlingState | "">("");
  const rows = data?.filter((r) => (!level || riskLevel(r.risk_score) === level) && (!handling || STATE_OF[r.status] === handling));

  return (
    <Panel
      title={title}
      action={
        <Button variant="quiet" className="h-7 px-2 text-xs" onClick={onClose}>
          סגירה
        </Button>
      }
    >
      <div className="flex flex-wrap gap-2 border-b border-line px-4 py-3">
        <select aria-label="סינון לפי רמה" value={level} onChange={(e) => setLevel(e.target.value as RiskLevel | "")} className={clsx(inputCls, "text-sm")}>
          <option value="">כל הרמות</option>
          {LEVELS.map((l) => (
            <option key={l} value={l}>
              {RISK_LEVEL_HE[l]}
            </option>
          ))}
        </select>
        <select aria-label="סינון לפי טיפול" value={handling} onChange={(e) => setHandling(e.target.value as HandlingState | "")} className={clsx(inputCls, "text-sm")}>
          <option value="">כל מצבי הטיפול</option>
          {HANDLING_STATES.map((s) => (
            <option key={s} value={s}>
              {HANDLING_STATE_HE[s]}
            </option>
          ))}
        </select>
      </div>
      {error && (
        <p role="alert" className="px-4 py-3 text-sm text-status-down">
          {error}
        </p>
      )}
      {!rows ? (
        !error && <EmptyState>טוען…</EmptyState>
      ) : rows.length === 0 ? (
        <EmptyState>{data?.length ? "אין אירועים שמתאימים לסינון" : "אין אירועים"}</EmptyState>
      ) : (
        <ul className="max-h-96 overflow-y-auto">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-2.5 last:border-b-0">
              <div className="min-w-0">
                {/* Title comes from an external report: rendered as plain text. */}
                <p className="font-medium">{r.title_he}</p>
                <p className="text-xs text-ink-3">
                  {showCity && <>{r.city_name_he}, </>}
                  {INCIDENT_STATUS_HE[r.status]}, <Num>{formatDateTime(r.created_at)}</Num>
                </p>
              </div>
              <RiskScore score={r.risk_score} />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

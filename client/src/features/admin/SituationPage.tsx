/**
 * System-wide situation (/admin/situation). OWNER: foundation. Admin only, read only.
 * Data comes from the server (RLS gives the admin nothing directly) and is polled.
 */
import clsx from "clsx";
import { useCallback, useEffect, useState } from "react";
import {
  AGENCY_CATEGORY_HE,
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
import { Button, EmptyState, Panel, RiskGlyph, RiskScore } from "../../app/ui.tsx";
import { api } from "../../lib/api.ts";
import { Num, formatDateTime, formatTime } from "../../lib/format.tsx";
import { CountryMap } from "./CountryMap.tsx";
import { inputCls } from "./form.tsx";

const POLL_MS = 10_000;
const LEVELS: RiskLevel[] = ["critical", "high", "medium", "low"];
const LEVEL_SAMPLE: Record<RiskLevel, number> = { critical: 80, high: 60, medium: 40, low: 0 };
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

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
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
          <CitiesTable cities={data.cities} selectedId={selection?.kind === "city" ? selection.id : null} onSelect={(id) => toggle({ kind: "city", id })} />
          {selectedCity && <IncidentList key={selectedCity.id} title={`אירועים ב${selectedCity.name_he} (${selectedCity.city_code})`} path={`/admin/incidents?cityId=${selectedCity.id}`} onClose={() => setSelection(null)} />}
          <AgenciesTable agencies={data.agencies} selectedId={selection?.kind === "agency" ? selection.id : null} onSelect={(id) => toggle({ kind: "agency", id })} />
          {selectedAgency && <IncidentList key={selectedAgency.id} title={`אירועים שדיווח ${selectedAgency.name_he}`} path={`/admin/incidents?agencyId=${selectedAgency.id}`} showCity onClose={() => setSelection(null)} />}
        </div>
      </div>
    </div>
  );
}

const th = "px-3 py-2 text-start font-normal whitespace-nowrap";
const td = "px-3 py-2.5";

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

function CitiesTable({ cities, selectedId, onSelect }: { cities: SituationCity[]; selectedId: string | null; onSelect: (id: string) => void }) {
  return (
    <Panel title="מצב הערים, מהחמורה לקלה" bodyClassName="overflow-x-auto">
      {cities.length === 0 ? (
        <EmptyState>עדיין לא הוקמו ערים</EmptyState>
      ) : (
        <table className="w-full text-sm">
          <thead className="text-xs text-ink-3">
            <tr className="border-b border-line">
              <th className={th}>עיר</th>
              {LEVELS.map((l) => (
                <th key={l} className={th}>
                  <span className="inline-flex items-center gap-1.5">
                    <RiskGlyph score={LEVEL_SAMPLE[l]} size="sm" />
                    {RISK_LEVEL_HE[l]}
                  </span>
                </th>
              ))}
              {HANDLING_STATES.map((s, i) => (
                <th key={s} className={clsx(th, i === 0 && "border-s border-line")}>
                  {HANDLING_STATE_HE[s]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cities.map((c) => (
              <tr key={c.id} className={clsx("border-b border-line last:border-b-0", c.id === selectedId && "bg-green-wash")}>
                <td className={td}>
                  <NameButton selected={c.id === selectedId} onClick={() => onSelect(c.id)}>
                    {c.name_he}
                  </NameButton>
                  <p className="flex items-center gap-2 text-xs text-ink-3">
                    <Num className="font-mono">{c.city_code}</Num>
                    {c.hotspot && <span className="font-medium text-alert">מוקד פעילות</span>}
                  </p>
                </td>
                {LEVELS.map((l) => (
                  <td key={l} className={td}>
                    <Count value={c.open_by_level[l]} strong={l === "critical"} />
                  </td>
                ))}
                {HANDLING_STATES.map((s, i) => (
                  <td key={s} className={clsx(td, i === 0 && "border-s border-line")}>
                    <Count value={c.handling[s]} strong={s === "untreated"} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="border-t border-line px-3 py-2 text-xs text-ink-3">עמודות הרמה סופרות אירועים פתוחים בלבד. עמודות הטיפול סופרות את כל האירועים.</p>
    </Panel>
  );
}

function AgenciesTable({ agencies, selectedId, onSelect }: { agencies: SituationAgency[]; selectedId: string | null; onSelect: (id: string) => void }) {
  return (
    <Panel title="מצב הגופים" bodyClassName="overflow-x-auto">
      {agencies.length === 0 ? (
        <EmptyState>עדיין לא הוקמו גופים</EmptyState>
      ) : (
        <table className="w-full text-sm">
          <thead className="text-xs text-ink-3">
            <tr className="border-b border-line">
              <th className={th}>גוף</th>
              <th className={th}>במערכת</th>
              <th className={th}>ערים</th>
              <th className={th}>משתמשים</th>
              <th className={th}>דיווח אחרון</th>
              {HANDLING_STATES.map((s, i) => (
                <th key={s} className={clsx(th, i === 0 && "border-s border-line")}>
                  {HANDLING_STATE_HE[s]}
                </th>
              ))}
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
                  </p>
                </td>
                <td className={clsx(td, "whitespace-nowrap text-xs")}>
                  {a.active ? <span className="text-green-ink">פעיל</span> : <span className="text-status-down">מושבת</span>}
                </td>
                <td className={td}>
                  <Count value={a.city_count} />
                </td>
                <td className={td}>
                  <Count value={a.user_count} />
                </td>
                <td className={clsx(td, "whitespace-nowrap text-xs text-ink-2")}>{a.last_report_at ? <Num>{formatDateTime(a.last_report_at)}</Num> : "אין דיווחים"}</td>
                {HANDLING_STATES.map((s, i) => (
                  <td key={s} className={clsx(td, i === 0 && "border-s border-line")}>
                    <Count value={a.handling[s]} strong={s === "untreated"} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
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

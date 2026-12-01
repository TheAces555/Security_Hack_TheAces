/**
 * Agency portal (/agency). OWNER: Team A.
 * An agency user reports an incident to a city that authorised the agency, and sees its own reports.
 * The server re-checks everything: the city list here is only a convenience.
 */
import clsx from "clsx";
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { DOMAINS, DOMAIN_HE, REPORTED_SEVERITY_HE, type AgencyCityOption, type AgencyReportSubmission, type Domain, type Report } from "@ccc/shared";
import { useAuth } from "../../app/auth.ts";
import { toast } from "../../app/toast.tsx";
import { Button, EmptyState, Panel } from "../../app/ui.tsx";
import { api } from "../../lib/api.ts";
import { Num, formatDateTime } from "../../lib/format.tsx";
import { supabase } from "../../lib/supabase.ts";
import { LocationPicker } from "./LocationPicker.tsx";

const SEVERITIES = [1, 2, 3, 4, 5] as const;
type Severity = (typeof SEVERITIES)[number];

/** Local time for <input type="datetime-local">, e.g. 2026-12-01T12:30 */
function localNow(): string {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

const inputCls = "h-9 rounded-md border border-line-strong bg-surface px-3 text-ink focus:border-green-ink focus:outline-none";

function Field({ label, optional, children }: { label: string; optional?: boolean; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="text-ink-2">
        {label}
        {optional && <span className="ms-1 text-xs text-ink-3">(רשות)</span>}
      </span>
      {children}
    </label>
  );
}

export function AgencyPage() {
  const me = useAuth((s) => s.me);
  const [cities, setCities] = useState<AgencyCityOption[] | null>(null);
  const [reports, setReports] = useState<(Report & { cities: { name_he: string } | null })[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    // RLS returns only this agency's own reports.
    const { data, error } = await supabase.from("reports").select("*, cities(name_he)").order("created_at", { ascending: false }).limit(50);
    if (error) setLoadError(error.message);
    else setReports((data as typeof reports) ?? []);
  }, []);

  useEffect(() => {
    api
      .get<AgencyCityOption[]>("/v1/cities")
      .then(setCities)
      .catch((e: unknown) => setLoadError(e instanceof Error ? e.message : "טעינת הערים נכשלה"));
    void loadReports();
  }, [loadReports]);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5 p-6">
      <div>
        <h1 className="text-xl font-semibold">דיווח על אירוע</h1>
        <p className="mt-0.5 text-sm text-ink-2">
          {me?.agency?.name_he} <Num className="font-mono text-xs text-ink-3">{me?.agency?.agency_code}</Num>
        </p>
      </div>
      {loadError && <p role="alert" className="text-sm text-status-down">{loadError}</p>}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <Panel title="דיווח חדש">
          {cities === null ? (
            <EmptyState>טוען…</EmptyState>
          ) : cities.length === 0 ? (
            <EmptyState>הגוף עדיין לא מורשה לדווח לאף עיר. פנו למנהל המערכת.</EmptyState>
          ) : (
            <ReportForm cities={cities} onSent={loadReports} />
          )}
        </Panel>

        <Panel title="הדיווחים שלכם">
          {reports === null ? (
            <EmptyState>טוען…</EmptyState>
          ) : reports.length === 0 ? (
            <EmptyState>עדיין לא נשלחו דיווחים</EmptyState>
          ) : (
            <ul>
              {reports.map((r) => (
                <li key={r.id} className="border-b border-line px-4 py-3 last:border-b-0">
                  <p className="font-medium">{r.title_he}</p>
                  <p className="mt-0.5 text-xs text-ink-3">
                    {r.cities?.name_he}, {DOMAIN_HE[r.domain]}, חומרה {REPORTED_SEVERITY_HE[r.reported_severity]}, <Num>{formatDateTime(r.created_at)}</Num>
                  </p>
                  <p className="mt-0.5 text-xs text-ink-3">{r.incident_id ? "התקבל ושויך לאירוע" : "התקבל"}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

function ReportForm({ cities, onSent }: { cities: AgencyCityOption[]; onSent: () => Promise<void> }) {
  const [cityCode, setCityCode] = useState(cities.length === 1 ? cities[0]!.cityCode : "");
  const [domain, setDomain] = useState<Domain | "">("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [severity, setSeverity] = useState<Severity | null>(null);
  const [occurredAt, setOccurredAt] = useState(localNow);
  const [location, setLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [areaName, setAreaName] = useState("");
  const [assets, setAssets] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const city = useMemo(() => cities.find((c) => c.cityCode === cityCode) ?? null, [cities, cityCode]);

  function reset() {
    setDomain("");
    setTitle("");
    setDescription("");
    setSeverity(null);
    setOccurredAt(localNow());
    setLocation(null);
    setAreaName("");
    setAssets([]);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!city) return setError("יש לבחור עיר");
    if (!domain) return setError("יש לבחור תחום");
    if (!severity) return setError("יש לבחור חומרה");
    const when = new Date(occurredAt);
    if (Number.isNaN(when.getTime())) return setError("זמן האירוע לא תקין");
    if (when.getTime() > Date.now() + 5 * 60_000) return setError("זמן האירוע לא יכול להיות בעתיד");

    const body: AgencyReportSubmission = {
      cityCode: city.cityCode,
      report: {
        occurredAt: when.toISOString(),
        domain,
        titleHe: title.trim(),
        descriptionHe: description.trim() || undefined,
        reportedSeverity: severity,
        lat: location?.lat,
        lng: location?.lng,
        areaName: areaName.trim() || undefined,
        affectedAssetKeys: assets.length ? assets : undefined,
      },
    };
    setBusy(true);
    try {
      await api.post<{ reportId: string }>("/v1/reports", body);
      toast(`הדיווח נשלח לעיריית ${city.nameHe}`, { tone: "success" });
      reset();
      await onSent();
    } catch (err) {
      setError(err instanceof Error ? err.message : "שליחת הדיווח נכשלה");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 p-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="עיר">
          <select
            required
            value={cityCode}
            onChange={(e) => {
              setCityCode(e.target.value);
              setLocation(null);
              setAssets([]);
            }}
            className={inputCls}
          >
            <option value="">בחירת עיר</option>
            {cities.map((c) => (
              <option key={c.cityCode} value={c.cityCode}>
                {c.nameHe} ({c.cityCode})
              </option>
            ))}
          </select>
        </Field>
        <Field label="תחום">
          <select required value={domain} onChange={(e) => setDomain(e.target.value as Domain)} className={inputCls}>
            <option value="">בחירת תחום</option>
            {DOMAINS.map((d) => (
              <option key={d} value={d}>
                {DOMAIN_HE[d]}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <Field label="כותרת">
        <input required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="מה קרה, במשפט אחד" className={inputCls} />
      </Field>

      <Field label="תיאור" optional>
        <textarea
          maxLength={4000}
          rows={4}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="מה ראיתם, מה מושפע, מה כבר נעשה"
          className="rounded-md border border-line-strong bg-surface px-3 py-2 text-ink focus:border-green-ink focus:outline-none"
        />
      </Field>

      <fieldset className="flex flex-col gap-1.5 text-sm">
        <legend className="mb-1.5 text-ink-2">חומרה</legend>
        <div className="grid grid-cols-5 gap-1.5">
          {SEVERITIES.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={severity === s}
              onClick={() => setSeverity(s)}
              className={clsx(
                "flex h-12 flex-col items-center justify-center rounded-md border text-xs transition-colors",
                severity === s ? "border-ink bg-ink text-paper" : "border-line-strong bg-surface text-ink-2 hover:bg-sunken",
              )}
            >
              <Num className="text-base font-semibold leading-none">{s}</Num>
              <span className="mt-1">{REPORTED_SEVERITY_HE[s]}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <Field label="מתי קרה">
        <input required type="datetime-local" dir="ltr" value={occurredAt} max={localNow()} onChange={(e) => setOccurredAt(e.target.value)} className={clsx(inputCls, "text-start")} />
      </Field>

      {city && (
        <>
          <Field label="מיקום" optional>
            <div className="h-56 overflow-hidden rounded-md border border-line-strong">
              <LocationPicker key={city.cityCode} center={city.center} value={location} onChange={setLocation} />
            </div>
            <span className="text-xs text-ink-3">
              {location ? (
                <>
                  נבחר מיקום: <Num>{location.lat.toFixed(4)}, {location.lng.toFixed(4)}</Num>{" "}
                  <button type="button" className="underline" onClick={() => setLocation(null)}>
                    ניקוי
                  </button>
                </>
              ) : (
                "לחיצה על המפה מסמנת את מיקום האירוע"
              )}
            </span>
          </Field>
          <Field label="שם האזור" optional>
            <input maxLength={200} value={areaName} onChange={(e) => setAreaName(e.target.value)} placeholder="שכונה, רחוב או מתקן" className={inputCls} />
          </Field>
          <div className="flex flex-col gap-1.5 text-sm">
            <span className="text-ink-2">
              שירותים שנפגעו <span className="text-xs text-ink-3">(רשות)</span>
            </span>
            {city.services.length === 0 ? (
              <span className="text-xs text-ink-3">לעיר הזו עדיין לא הוגדרו שירותים</span>
            ) : (
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {city.services.map((s) => (
                  <label key={s.key} className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={assets.includes(s.key)}
                      onChange={(e) => setAssets((a) => (e.target.checked ? [...a, s.key] : a.filter((k) => k !== s.key)))}
                      className="size-4 accent-[var(--color-green-ink)]"
                    />
                    {s.nameHe}
                  </label>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {error && (
        <p role="alert" className="text-sm text-status-down">
          {error}
        </p>
      )}
      <Button type="submit" variant="primary" disabled={busy} className="h-10">
        {busy ? "שולח…" : "שליחת דיווח"}
      </Button>
    </form>
  );
}

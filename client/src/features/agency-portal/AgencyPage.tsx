/**
 * Agency portal (/agency). OWNER: Team A.
 * An agency user reports an incident to a city that authorised the agency, and sees its own reports.
 * The server re-checks everything: the city list here is only a convenience.
 */
import clsx from "clsx";
import { Mic, Square } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode, type TextareaHTMLAttributes } from "react";
import { DOMAINS, DOMAIN_HE, REPORTED_SEVERITY_HE, type AgencyCityOption, type AgencyReportSubmission, type Domain, type Report } from "@ccc/shared";
import { useAuth } from "../../app/auth.ts";
import { toast } from "../../app/toast.tsx";
import { Button, EmptyState, Panel } from "../../app/ui.tsx";
import { api } from "../../lib/api.ts";
import { Num, formatDateTime } from "../../lib/format.tsx";
import { supabase } from "../../lib/supabase.ts";
import { LocationPicker, type MapMarker } from "./LocationPicker.tsx";

const SEVERITIES = [1, 2, 3, 4, 5] as const;
type Severity = (typeof SEVERITIES)[number];
type ReportRow = Report & { cities: { name_he: string } | null };

/** Severity ramp reuses the app's one-hue risk colours (light → dark); always paired with the Hebrew label. */
const SEVERITY_HEX: Record<Severity, string> = { 1: "#d48f72", 2: "#d48f72", 3: "#c4643f", 4: "#a3402a", 5: "#76271b" };
const SEVERITY_TEXT_CLS: Record<Severity, string> = {
  1: "text-risk-low",
  2: "text-risk-low",
  3: "text-risk-medium",
  4: "text-risk-high",
  5: "text-risk-critical",
};

/** Local time for <input type="datetime-local">, e.g. 2026-12-01T12:30 */
function localNow(): string {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

/**
 * 16px text on phones: iOS Safari zooms the page into any field under 16px on focus and leaves it zoomed.
 * w-full + min-w-0 keep fields (notably iOS's date-time input, which has a large intrinsic width) inside the screen.
 */
const inputCls = "h-10 w-full min-w-0 rounded-md border border-line-strong bg-surface px-3 text-base text-ink focus:border-green-ink focus:outline-none sm:h-9 sm:text-sm";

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

function StatTile({ label, value }: { label: string; value: number }) {
  return (
    <div className="min-w-[88px] flex-1 rounded-lg border border-line bg-surface px-3 py-2 sm:px-4 sm:py-3">
      <Num className="mb-0.5 block text-xl font-semibold leading-none text-ink sm:text-2xl">{value}</Num>
      <span className="text-xs text-ink-3">{label}</span>
    </div>
  );
}

export function AgencyPage() {
  const me = useAuth((s) => s.me);
  const [cities, setCities] = useState<AgencyCityOption[] | null>(null);
  const [reports, setReports] = useState<ReportRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [cityCode, setCityCode] = useState("");
  const [location, setLocation] = useState<{ lat: number; lng: number } | null>(null);

  const loadReports = useCallback(async () => {
    // RLS returns only this agency's own reports.
    const { data, error } = await supabase.from("reports").select("*, cities(name_he)").order("created_at", { ascending: false }).limit(50);
    if (error) setLoadError(error.message);
    else setReports((data as ReportRow[]) ?? []);
  }, []);

  useEffect(() => {
    api
      .get<AgencyCityOption[]>("/v1/cities")
      .then((list) => {
        setCities(list);
        if (list.length === 1) setCityCode(list[0]!.cityCode);
      })
      .catch((e: unknown) => setLoadError(e instanceof Error ? e.message : "טעינת הערים נכשלה"));
    void loadReports();
  }, [loadReports]);

  const city = useMemo(() => cities?.find((c) => c.cityCode === cityCode) ?? null, [cities, cityCode]);
  const mapCity = city ?? cities?.[0] ?? null;

  const stats = useMemo(() => {
    const total = reports?.length ?? 0;
    const matched = reports?.filter((r) => r.incident_id).length ?? 0;
    return { total, pending: total - matched, matched };
  }, [reports]);

  const mapMarkers = useMemo<MapMarker[]>(() => {
    if (!mapCity || !reports) return [];
    return reports
      .filter((r) => r.lat != null && r.lng != null && r.cities?.name_he === mapCity.nameHe)
      .map((r) => ({ id: r.id, lat: r.lat!, lng: r.lng!, title: `${r.title_he} — חומרה ${REPORTED_SEVERITY_HE[r.reported_severity]}`, colorHex: SEVERITY_HEX[r.reported_severity] }));
  }, [reports, mapCity]);

  function handleCityChange(code: string) {
    setCityCode(code);
    setLocation(null);
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4 p-3 sm:gap-5 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">דיווח על אירוע</h1>
          <p className="mt-0.5 text-sm text-ink-2">
            {me?.agency?.name_he} <Num className="font-mono text-xs text-ink-3">{me?.agency?.agency_code}</Num>
          </p>
        </div>
        <div className="flex flex-wrap gap-2 sm:gap-3">
          <StatTile label="סה״כ דיווחים" value={stats.total} />
          <StatTile label="ממתינים לשיוך" value={stats.pending} />
          <StatTile label="שויכו לאירוע" value={stats.matched} />
        </div>
      </div>
      {loadError && <p role="alert" className="text-sm text-status-down">{loadError}</p>}

      {/* Explicit minmax(0,1fr) on phones: an implicit grid column grows to its widest child and pushes the page off-screen. */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Panel title="דיווח חדש">
          {cities === null ? (
            <EmptyState>טוען…</EmptyState>
          ) : cities.length === 0 ? (
            <EmptyState>הגוף עדיין לא מורשה לדווח לאף עיר. פנו למנהל המערכת.</EmptyState>
          ) : (
            <ReportForm cities={cities} cityCode={cityCode} onCityCodeChange={handleCityChange} location={location} onLocationChange={setLocation} onSent={loadReports} />
          )}
        </Panel>

        <div className="flex min-h-0 flex-col gap-5">
          <Panel title="מפת דיווחים" className="h-72 shrink-0" bodyClassName="overflow-hidden rounded-b-lg">
            {mapCity ? (
              <LocationPicker key={mapCity.cityCode} center={mapCity.center} value={location} onChange={setLocation} markers={mapMarkers} />
            ) : (
              <EmptyState>אין עדיין עיר זמינה להצגה במפה</EmptyState>
            )}
          </Panel>

          <Panel title="הדיווחים שלכם" className="min-h-0 flex-1" bodyClassName="overflow-y-auto">
            {reports === null ? (
              <EmptyState>טוען…</EmptyState>
            ) : reports.length === 0 ? (
              <EmptyState>עדיין לא נשלחו דיווחים</EmptyState>
            ) : (
              <ul>
                {reports.map((r) => (
                  <li key={r.id} className="flex items-start justify-between gap-3 border-b border-line px-4 py-2.5 last:border-b-0">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{r.title_he}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-ink-3">
                        <span>{r.cities?.name_he}</span>
                        <span>·</span>
                        <span>{DOMAIN_HE[r.domain]}</span>
                        <span>·</span>
                        <span className={clsx("font-medium", SEVERITY_TEXT_CLS[r.reported_severity])}>{REPORTED_SEVERITY_HE[r.reported_severity]}</span>
                        <span>·</span>
                        <Num>{formatDateTime(r.created_at)}</Num>
                      </p>
                    </div>
                    <span
                      className={clsx(
                        "shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium",
                        r.incident_id ? "bg-green-wash text-green-ink" : "bg-sunken text-ink-3",
                      )}
                    >
                      {r.incident_id ? "שויך לאירוע" : "ממתין"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

// Minimal ambient shape for the Web Speech API (not in the default DOM lib); dictation is best-effort only.
interface DictationResultEvent {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}
interface DictationErrorEvent {
  error: string;
}
interface DictationRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: DictationResultEvent) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: DictationErrorEvent) => void) | null;
  start(): void;
  stop(): void;
}
type DictationCtor = new () => DictationRecognition;

function getDictationCtor(): DictationCtor | null {
  const w = window as unknown as { SpeechRecognition?: DictationCtor; webkitSpeechRecognition?: DictationCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Web Speech API error codes → a Hebrew explanation people can act on. */
const DICTATION_ERROR_HE: Record<string, string> = {
  "not-allowed": "הגישה למיקרופון נחסמה. אשרו הרשאת מיקרופון בהגדרות הדפדפן לאתר הזה ונסו שוב.",
  "service-not-allowed": "הגישה למיקרופון נחסמה. אשרו הרשאת מיקרופון בהגדרות הדפדפן לאתר הזה ונסו שוב.",
  "no-speech": "לא זוהה דיבור. נסו שוב ודברו מיד אחרי הלחיצה.",
  "audio-capture": "לא נמצא מיקרופון במכשיר.",
  network: "אין חיבור רשת לשירות התמלול. בדקו את החיבור לאינטרנט ונסו שוב.",
  "language-not-supported": "השפה העברית אינה נתמכת בדפדפן הזה.",
};

/** Textarea with an optional mic button that dictates Hebrew speech into it (Web Speech API; hidden where unsupported). */
function DictationTextarea({ value, onChange, ...rest }: { value: string; onChange: (v: string) => void } & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange">) {
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<DictationRecognition | null>(null);
  const supportsDictation = useMemo(() => getDictationCtor() !== null, []);

  function toggle() {
    if (listening) {
      recognitionRef.current?.stop();
      return;
    }
    const Ctor = getDictationCtor();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = "he-IL";
    rec.continuous = false;
    rec.interimResults = false;
    rec.onresult = (e) => {
      const text = Array.from(e.results)
        .map((r) => r[0]?.transcript ?? "")
        .join(" ")
        .trim();
      if (text) onChange(value ? `${value} ${text}` : text);
    };
    rec.onend = () => setListening(false);
    rec.onerror = (e) => {
      setListening(false);
      toast(DICTATION_ERROR_HE[e.error] ?? `התמלול נכשל (${e.error})`, { tone: "error" });
    };
    recognitionRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      // start() throws if a recognition is already running (e.g. a leftover instance); surface it instead of failing silently.
      toast("לא ניתן להפעיל תמלול קולי כרגע. נסו שוב.", { tone: "error" });
    }
  }

  useEffect(() => () => recognitionRef.current?.stop(), []);

  return (
    <div className="relative">
      <textarea
        {...rest}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-md border border-line-strong bg-surface px-3 py-2 pe-11 text-base text-ink focus:border-green-ink focus:outline-none sm:text-sm"
      />
      {supportsDictation && (
        <button
          type="button"
          onClick={toggle}
          title={listening ? "עצירת הקלטה" : "תמלול קולי"}
          aria-pressed={listening}
          className={clsx(
            "absolute left-2 top-2 inline-grid size-8 shrink-0 place-items-center rounded-full transition-colors",
            listening ? "bg-status-down text-paper" : "bg-sunken text-ink-2 hover:bg-line-strong",
          )}
        >
          {listening ? <Square className="size-3.5" /> : <Mic className="size-4" />}
        </button>
      )}
      {listening && <span className="absolute bottom-1.5 left-11 text-xs text-status-down">מאזין…</span>}
    </div>
  );
}

function ReportForm({
  cities,
  cityCode,
  onCityCodeChange,
  location,
  onLocationChange,
  onSent,
}: {
  cities: AgencyCityOption[];
  cityCode: string;
  onCityCodeChange: (code: string) => void;
  location: { lat: number; lng: number } | null;
  onLocationChange: (p: { lat: number; lng: number } | null) => void;
  onSent: () => Promise<void>;
}) {
  const [domain, setDomain] = useState<Domain | "">("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [severity, setSeverity] = useState<Severity | null>(null);
  const [occurredAt, setOccurredAt] = useState(localNow);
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
    onLocationChange(null);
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
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2">
        <Field label="עיר">
          <select
            required
            value={cityCode}
            onChange={(e) => {
              onCityCodeChange(e.target.value);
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
        <DictationTextarea value={description} onChange={setDescription} maxLength={4000} rows={4} placeholder="מה ראיתם, מה מושפע, מה כבר נעשה (אפשר גם להכתיב בקול)" />
      </Field>

      <fieldset className="flex flex-col gap-1.5 text-sm">
        <legend className="mb-1.5 text-ink-2">חומרה</legend>
        <div className="grid grid-cols-5 gap-1 sm:gap-1.5">
          {SEVERITIES.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={severity === s}
              onClick={() => setSeverity(s)}
              className={clsx(
                "flex h-12 min-w-0 flex-col items-center justify-center overflow-hidden rounded-md border px-0.5 text-[10px] transition-colors sm:text-xs",
                severity === s ? "border-ink bg-ink text-paper" : "border-line-strong bg-surface text-ink-2 hover:bg-sunken",
              )}
            >
              <Num className="text-sm font-semibold leading-none sm:text-base">{s}</Num>
              <span className="mt-1 w-full truncate text-center leading-none">{REPORTED_SEVERITY_HE[s]}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <Field label="מתי קרה">
        <input required type="datetime-local" dir="ltr" value={occurredAt} max={localNow()} onChange={(e) => setOccurredAt(e.target.value)} className={clsx(inputCls, "block text-start")} />
      </Field>

      {city && (
        <>
          <Field label="מיקום" optional>
            <span className="text-xs text-ink-3">
              {location ? (
                <>
                  נבחר מיקום: <Num>{location.lat.toFixed(4)}, {location.lng.toFixed(4)}</Num>{" "}
                  <button type="button" className="underline" onClick={() => onLocationChange(null)}>
                    ניקוי
                  </button>
                </>
              ) : (
                <>
                  לחיצה על המפה <span className="lg:hidden">(מתחת לטופס)</span>
                  {/* RTL grid: the form is the first (right) column, so the map sits to its left. */}
                  <span className="hidden lg:inline">(משמאל)</span> מסמנת את מיקום האירוע
                </>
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

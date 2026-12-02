import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { FilePlus, Sparkles, X } from 'lucide-react';
import {
  REPORT_EVENT_TYPES, REPORT_EVENT_TYPE_HE, REPORT_IMPACT_UNITS, REPORT_IMPACT_UNIT_HE,
  REPORTED_EVENT_STATUSES, REPORTED_EVENT_STATUS_HE, REPORTED_SEVERITIES, REPORTED_SEVERITY_HE,
  REPORTED_SOURCES, REPORTED_SOURCE_HE, REPORTED_VERIFICATION_LEVELS, REPORTED_VERIFICATION_LEVEL_HE,
  scoreText,
} from '@ccc/shared';
import { ATTACK_TYPES, REPORTED_SEVERITY_TONE, SEVERITY_META } from '../constants';
import { DictationTextarea } from '../../agency-portal/DictationTextarea';
import { LocationPicker } from '../../agency-portal/LocationPicker';
import { useFocusTrap } from '../hooks/useFocusTrap';
import type { NewEventInput } from '../types';
import { nowLocalDateTime, validateNewEvent, type NewEventErrors } from '../utils/validation';

export type EventFormValues = Omit<NewEventInput, 'cityCode'>;

interface Props {
  /** The city's service nodes; chosen keys go to the report's affected_asset_keys. */
  serviceOptions: Array<{ key: string; name: string }>;
  /** Where the location map opens; null hides the map (city not loaded). */
  cityCenter: { lat: number; lng: number; zoom: number } | null;
  onClose: () => void;
  onSubmit: (values: EventFormValues) => Promise<void>;
  /** Agency portal only: which city the report goes to. A city user's own city is implied. */
  citySelect?: {
    options: Array<{ code: string; name: string }>;
    value: string;
    onChange: (code: string) => void;
  };
}

const EMPTY: EventFormValues = {
  title: '',
  eventType: '',
  attackType: '',
  severity: null,
  location: '',
  occurredAt: '',
  observedAt: '',
  reportedStatus: '',
  reportedSource: '',
  verificationLevel: '',
  impactValue: '',
  impactUnit: '',
  impactBasis: '',
  impactBasisTotal: '',
  description: '',
  affectedServices: [],
  pin: null,
};

/** 16px text on phones: iOS Safari zooms into any field under 16px on focus and leaves the page zoomed. */
const inputCls =
  'w-full min-w-0 rounded-xl border bg-white px-3 text-base sm:text-sm text-ink placeholder:text-muted focus:outline-2 focus:outline-sky/60 aria-[invalid=true]:border-ember aria-[invalid=true]:bg-ember-soft/40';

const severityOptions = [...REPORTED_SEVERITIES].reverse();
const suggestedSeverity = { critical: 5, high: 4, medium: 3, low: 2 } as const;

export function AddEventModal({ serviceOptions, cityCenter, onClose, onSubmit, citySelect }: Props) {
  const [values, setValues] = useState<EventFormValues>(EMPTY);
  const [errors, setErrors] = useState<NewEventErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [cityMissing, setCityMissing] = useState(false);

  // Keyword-based severity suggestion (shared/src/severityKeywords.ts). Advisory only: never applied by itself.
  const suggestion = useMemo(() => {
    const serviceNames = serviceOptions.filter((o) => values.affectedServices?.includes(o.key)).map((o) => o.name);
    return scoreText([values.title, values.attackType, values.description ?? '', ...serviceNames].join(' '));
  }, [values.title, values.attackType, values.description, values.affectedServices, serviceOptions]);
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const previousSubmission = useRef<{ snapshot: string; id: string } | null>(null);
  const uid = useId();
  const fid = (name: string) => `${uid}-${name}`;

  useFocusTrap(dialogRef, true, () => !submitting && onClose(), titleRef);

  // Lock page scroll behind the modal.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const set = <K extends keyof EventFormValues>(key: K, value: EventFormValues[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    if (key in errors) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const handleSubmit = async (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const found = validateNewEvent(values);
    if (ev.currentTarget.querySelector<HTMLInputElement>(`#${CSS.escape(fid('occurredAt'))}`)?.validity.badInput) {
      found.occurredAt = 'יש להשלים תאריך ושעה או להשאיר את השדה ריק';
    }
    if (ev.currentTarget.querySelector<HTMLInputElement>(`#${CSS.escape(fid('observedAt'))}`)?.validity.badInput) {
      found.observedAt = 'יש להשלים תאריך ושעת תצפית או להשאיר את השדה ריק';
    }
    if (ev.currentTarget.querySelector<HTMLInputElement>(`#${CSS.escape(fid('impactValue'))}`)?.validity.badInput) {
      found.impactValue = 'יש להזין כמות תקינה';
    }
    if (ev.currentTarget.querySelector<HTMLInputElement>(`#${CSS.escape(fid('impactBasisTotal'))}`)?.validity.badInput) {
      found.impactBasisTotal = 'יש להזין כמות כוללת תקינה';
    }
    const firstInvalid = (['title', 'eventType', 'occurredAt', 'observedAt', 'impactValue', 'impactBasisTotal'] as const).find((k) => found[k]);
    setErrors(found);
    if (citySelect && !citySelect.value) {
      setCityMissing(true);
      dialogRef.current?.querySelector<HTMLElement>(`#${CSS.escape(fid('city'))}`)?.focus();
      return;
    }
    if (firstInvalid) {
      dialogRef.current?.querySelector<HTMLElement>(`#${CSS.escape(fid(firstInvalid))}`)?.focus();
      return;
    }
    const snapshot = JSON.stringify({ city: citySelect?.value, values });
    if (previousSubmission.current?.snapshot !== snapshot) previousSubmission.current = { snapshot, id: crypto.randomUUID() };
    const externalReportId = previousSubmission.current.id;
    setSubmitting(true);
    try {
      await onSubmit({ ...values, externalReportId });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <div
        aria-hidden
        className="st-fade-in absolute inset-0 bg-forest/45 backdrop-blur-sm"
        onClick={() => !submitting && onClose()}
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={fid('title-h')}
        aria-describedby={fid('desc-h')}
        className="st-modal-in relative flex max-h-dvh w-full flex-col overflow-hidden bg-paper shadow-lift sm:max-h-[90dvh] sm:max-w-2xl sm:rounded-3xl max-sm:h-dvh"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-line bg-white px-5 py-4 sm:px-7">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-forest text-white">
              <FilePlus aria-hidden className="size-4" />
            </span>
            <div>
              <h2 id={fid('title-h')} className="text-lg font-medium text-ink">
                הוספת אירוע
              </h2>
              <p id={fid('desc-h')} className="text-sm text-muted">
                הדיווח נשלח למערכת, שמשייכת אותו לאירוע קיים או פותחת אירוע חדש
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="סגירת החלון"
            className="rounded-xl p-2 text-muted hover:bg-paper hover:text-ink focus-visible:outline-2 focus-visible:outline-sky-ink"
          >
            <X aria-hidden className="size-4" />
          </button>
        </div>

        <form noValidate onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="st-scroll flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-7">

            {citySelect && (
              <Field id={fid('city')} label="עיר" required error={cityMissing && !citySelect.value ? 'יש לבחור עיר' : undefined}>
                <select
                  id={fid('city')}
                  value={citySelect.value}
                  onChange={(e) => {
                    // Services and the map differ between cities, so previous choices no longer apply.
                    set('affectedServices', []);
                    set('pin', null);
                    citySelect.onChange(e.target.value);
                  }}
                  aria-invalid={cityMissing && !citySelect.value}
                  aria-required="true"
                  className={`${inputCls} h-11 border-line`}
                >
                  <option value="">בחירת עיר…</option>
                  {citySelect.options.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </select>
              </Field>
            )}

            <Field id={fid('title')} label="שם האירוע" required error={errors.title}>
              <input
                ref={titleRef}
                id={fid('title')}
                value={values.title}
                onChange={(e) => set('title', e.target.value)}
                aria-invalid={!!errors.title}
                aria-describedby={errors.title ? `${fid('title')}-err` : undefined}
                aria-required="true"
                maxLength={200}
                placeholder="לדוגמה: הפסקת חשמל במרכז העיר"
                className={`${inputCls} h-11 border-line`}
              />
            </Field>

            <div className="grid gap-5 sm:grid-cols-2">
              <SelectField id={fid('eventType')} label="סוג האירוע" required error={errors.eventType}
                value={values.eventType} options={REPORT_EVENT_TYPES} labels={REPORT_EVENT_TYPE_HE} emptyLabel="בחירת סוג אירוע…"
                onChange={(eventType) => {
                  set('eventType', eventType);
                  if (eventType !== 'CYBER') set('attackType', '');
                }} />

              {values.eventType === 'CYBER' && (
                <Field id={fid('attackType')} label="סוג התקיפה">
                  <select id={fid('attackType')} value={values.attackType} onChange={(e) => set('attackType', e.target.value)} className={`${inputCls} h-11 border-line`}>
                    <option value="">לא ידוע</option>
                    {ATTACK_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
                  </select>
                </Field>
              )}

              <Field id={fid('location')} label="מיקום האירוע">
                <input
                  id={fid('location')}
                  value={values.location}
                  onChange={(e) => set('location', e.target.value)}
                  maxLength={200}
                  placeholder="כתובת, אזור או אתר, אם ידוע"
                  className={`${inputCls} h-11 border-line`}
                />
              </Field>
            </div>

            {(cityCenter || citySelect) && (
              // A group, not a <label>: a label would forward map clicks to its first input.
              <div role="group" aria-labelledby={fid('pin')}>
                <p id={fid('pin')} className="mb-1.5 text-sm font-medium text-ink">
                  מיקום מדויק על המפה <span className="font-normal text-muted">(לא חובה)</span>
                </p>
                {cityCenter ? (
                  <LocationPicker key={citySelect?.value ?? 'own-city'} center={cityCenter} value={values.pin ?? null} onChange={(p) => set('pin', p)} />
                ) : (
                  // Agencies serving several cities pick one first: the map opens on that city's centre.
                  <div className="grid h-40 place-items-center rounded-xl border border-dashed border-line bg-paper px-4 text-center text-sm text-muted">
                    בחרו עיר למעלה כדי לסמן את מיקום האירוע על המפה
                  </div>
                )}
              </div>
            )}

            <Field id={fid('occurredAt')} label="תאריך ושעת תחילת האירוע" error={errors.occurredAt}>
              <input
                id={fid('occurredAt')}
                type="datetime-local"
                dir="ltr"
                value={values.occurredAt}
                max={nowLocalDateTime()}
                onChange={(e) => set('occurredAt', e.target.value)}
                aria-invalid={!!errors.occurredAt}
                aria-describedby={`${fid('occurredAt')}-hint${errors.occurredAt ? ` ${fid('occurredAt')}-err` : ''}`}
                className={`${inputCls} h-11 border-line text-start sm:max-w-64`}
              />
              <p id={`${fid('occurredAt')}-hint`} className="mt-1 text-xs text-muted">
                המועד משמש לחישוב תרומת הזמן לסיכון. אם הוא אינו ידוע, אפשר להשאיר את השדה ריק.
              </p>
            </Field>

            <Field id={fid('observedAt')} label="מועד תצפית במצב המדווח" error={errors.observedAt}>
              <input id={fid('observedAt')} type="datetime-local" dir="ltr" value={values.observedAt}
                max={nowLocalDateTime()} onChange={(e) => set('observedAt', e.target.value)} aria-invalid={!!errors.observedAt}
                aria-describedby={`${fid('observedAt')}-hint${errors.observedAt ? ` ${fid('observedAt')}-err` : ''}`}
                className={`${inputCls} h-11 border-line text-start sm:max-w-64`} />
              <p id={`${fid('observedAt')}-hint`} className="mt-1 text-xs text-muted">המועד שבו המצב נצפה בפועל, אם ידוע.</p>
            </Field>

            <fieldset>
              <legend className="mb-1.5 text-sm font-medium text-ink">רמת חומרה מדווחת</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {[...severityOptions, null].map((severity) => {
                  const level = severity === null ? 'unknown' : REPORTED_SEVERITY_TONE[severity];
                  const meta = SEVERITY_META[level];
                  const Icon = meta.icon;
                  const checked = values.severity === severity;
                  return (
                    <label
                      key={severity ?? 'unknown'}
                      className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-sky-ink ${
                        checked ? meta.tag + ' ring-2 ring-current/25' : 'border-line bg-white text-muted hover:bg-paper'
                      }`}
                    >
                      <input
                        type="radio"
                        name={fid('severity-radio')}
                        value={severity ?? ''}
                        checked={checked}
                        onChange={() => set('severity', severity)}
                        className="sr-only"
                      />
                      <Icon aria-hidden className="size-4" />
                      {severity === null ? meta.label : REPORTED_SEVERITY_HE[severity]}
                    </label>
                  );
                })}
              </div>
              <div aria-live="polite" className="mt-2 min-h-5">
                {suggestion.hits.length > 0 && (
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                    <Sparkles aria-hidden className="size-3.5" />
                    <span>
                      חומרה מוצעת:{' '}
                      <strong className={SEVERITY_META[suggestion.level].ink}>{SEVERITY_META[suggestion.level].label}</strong>
                      {' '}· בגלל: {suggestion.hits.slice(0, 4).map((h) => (h.weight < 0 ? `${h.term} (מוריד)` : h.term)).join(', ')}
                    </span>
                    {suggestedSeverity[suggestion.level] !== values.severity && (
                      <button
                        type="button"
                        onClick={() => set('severity', suggestedSeverity[suggestion.level])}
                        className="rounded-md px-1.5 py-0.5 font-medium text-forest underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-sky-ink"
                      >
                        שימוש בהצעה
                      </button>
                    )}
                  </p>
                )}
              </div>
            </fieldset>

            <div className="grid gap-5 sm:grid-cols-2">
              <SelectField id={fid('reportedStatus')} label="סטטוס מדווח של האירוע" value={values.reportedStatus}
                options={REPORTED_EVENT_STATUSES} labels={REPORTED_EVENT_STATUS_HE} onChange={(value) => set('reportedStatus', value)} />
              <SelectField id={fid('reportedSource')} label="מקור הדיווח" value={values.reportedSource}
                options={REPORTED_SOURCES} labels={REPORTED_SOURCE_HE} onChange={(value) => set('reportedSource', value)} />
              <SelectField id={fid('verificationLevel')} label="רמת אימות מדווחת" value={values.verificationLevel} emptyLabel="לא ידועה"
                options={REPORTED_VERIFICATION_LEVELS} labels={REPORTED_VERIFICATION_LEVEL_HE} onChange={(value) => set('verificationLevel', value)} />
            </div>

            <fieldset>
              <legend className="mb-1.5 text-sm font-medium text-ink">שירותים מושפעים</legend>
              {citySelect && !citySelect.value ? (
                <p className="text-xs text-muted">בחרו עיר כדי לראות את השירותים שלה</p>
              ) : serviceOptions.length === 0 ? (
                <p className="text-xs text-muted">לא הוגדרו שירותים לעיר</p>
              ) : (
                <div className="st-scroll grid max-h-40 gap-1 overflow-y-auto sm:grid-cols-2">
                  {serviceOptions.map((o) => {
                    const checked = values.affectedServices?.includes(o.key) ?? false;
                    return (
                      <label key={o.key} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-ink hover:bg-white">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            set(
                              'affectedServices',
                              checked
                                ? (values.affectedServices ?? []).filter((k) => k !== o.key)
                                : [...(values.affectedServices ?? []), o.key],
                            )
                          }
                          className="size-4 accent-forest"
                        />
                        {o.name}
                      </label>
                    );
                  })}
                </div>
              )}
              {values.affectedServices?.includes('power_grid') && <p className="mt-2 text-xs text-brown-ink">
                הבחירה מקשרת את הדיווח לרשת החשמל העירונית. אם הפגיעה ידועה רק בתוך מבנה, בחרו שירות מקומי מתאים או תעדו את ההיקף שידוע.
              </p>}
            </fieldset>

            <div className="grid gap-5 sm:grid-cols-2">
              <Field id={fid('impactValue')} label="היקף הפגיעה" error={errors.impactValue}>
                <input id={fid('impactValue')} type="number" min={0} step="any" inputMode="decimal"
                  value={values.impactValue} onChange={(e) => set('impactValue', e.target.value)} placeholder="כמות, אם ידועה"
                  aria-invalid={!!errors.impactValue} aria-describedby={errors.impactValue ? `${fid('impactValue')}-err` : undefined}
                  className={`${inputCls} h-11 border-line`} />
              </Field>
              <SelectField id={fid('impactUnit')} label="יחידת מדידה" value={values.impactUnit} emptyLabel="לא ידועה"
                options={REPORT_IMPACT_UNITS} labels={REPORT_IMPACT_UNIT_HE} onChange={(unit) => {
                  set('impactUnit', unit);
                  set('impactBasisTotal', '');
                  setErrors((current) => ({ ...current, impactValue: undefined, impactBasisTotal: undefined }));
                }} />
            </div>

            <Field id={fid('impactBasis')} label="בסיס להשוואת היקף הפגיעה">
              <input id={fid('impactBasis')} value={values.impactBasis} onChange={(e) => set('impactBasis', e.target.value)}
                maxLength={200} placeholder="לדוגמה: חיבורי מים בשכונה א׳, אם ידוע" className={`${inputCls} h-11 border-line`} />
            </Field>

            {values.impactUnit && values.impactUnit !== 'PERCENT' && (
              <Field id={fid('impactBasisTotal')} label="כמות כוללת בבסיס ההשוואה" error={errors.impactBasisTotal}>
                <input id={fid('impactBasisTotal')} type="number" min={0} step="any" inputMode="decimal"
                  value={values.impactBasisTotal} onChange={(e) => set('impactBasisTotal', e.target.value)}
                  placeholder="באותה יחידת מדידה, אם ידועה"
                  aria-invalid={!!errors.impactBasisTotal} aria-describedby={errors.impactBasisTotal ? `${fid('impactBasisTotal')}-err` : undefined}
                  className={`${inputCls} h-11 border-line`} />
              </Field>
            )}

            <Field id={fid('description')} label="תיאור">
              {/* Mic button dictates Hebrew speech into the field (where the browser supports it). */}
              <DictationTextarea
                id={fid('description')}
                value={values.description ?? ''}
                onChange={(v) => set('description', v)}
                rows={3}
                maxLength={4000}
                placeholder="מידע נוסף, אם יש (אפשר גם להכתיב בקול)"
                className={`${inputCls} resize-y border-line py-2.5`}
              />
            </Field>

          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2 border-t border-line bg-white px-5 py-4 sm:px-7">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="h-11 rounded-xl px-4 text-sm font-medium text-ink hover:bg-paper focus-visible:outline-2 focus-visible:outline-sky-ink"
            >
              ביטול
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-11 rounded-xl bg-forest px-5 text-sm font-medium text-white hover:bg-forest-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-ink disabled:opacity-70"
            >
              {submitting ? 'שולח…' : 'שליחת דיווח'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function SelectField<T extends string>({ id, label, value, options, labels, onChange, emptyLabel = 'לא ידוע', required, error }: {
  id: string;
  label: string;
  value: T | '';
  options: readonly T[];
  labels: Record<T, string>;
  onChange: (value: T | '') => void;
  emptyLabel?: string;
  required?: boolean;
  error?: string;
}) {
  return (
    <Field id={id} label={label} required={required} error={error}>
      <select id={id} value={value} onChange={(e) => onChange(options.find((option) => option === e.target.value) ?? '')}
        aria-required={required} aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined}
        className={`${inputCls} h-11 border-line`}>
        <option value="">{emptyLabel}</option>
        {options.map((option) => <option key={option} value={option}>{labels[option]}</option>)}
      </select>
    </Field>
  );
}

function Field({
  id,
  label,
  required,
  error,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink">
        {label}
        {required && (
          <>
            {' '}
            <span className="text-ember-ink" aria-hidden>*</span>
            <span className="sr-only">(חובה)</span>
          </>
        )}
      </label>
      {children}
      {error && <ErrorText id={`${id}-err`}>{error}</ErrorText>}
    </div>
  );
}

function ErrorText({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} className="mt-1 text-xs font-medium text-ember-ink">
      {children}
    </p>
  );
}

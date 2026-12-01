import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { FilePlus, Sparkles, X } from 'lucide-react';
import { scoreText } from '@ccc/shared';
import { CATEGORIES, SEVERITIES, SEVERITY_META } from '../constants';
import { LocationPicker } from '../../agency-portal/LocationPicker';
import { useFocusTrap } from '../hooks/useFocusTrap';
import type { NewEventInput, Severity } from '../types';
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
  category: '',
  severity: 'medium',
  location: '',
  occurredAt: '',
  description: '',
  affectedServices: [],
  pin: null,
};

const inputCls =
  'w-full rounded-xl border bg-white px-3 text-sm text-ink placeholder:text-muted focus:outline-2 focus:outline-sky/60 aria-[invalid=true]:border-ember aria-[invalid=true]:bg-ember-soft/40';

export function AddEventModal({ serviceOptions, cityCenter, onClose, onSubmit, citySelect }: Props) {
  const [values, setValues] = useState<EventFormValues>(() => ({ ...EMPTY, occurredAt: nowLocalDateTime() }));
  const [errors, setErrors] = useState<NewEventErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [cityMissing, setCityMissing] = useState(false);

  // Keyword-based severity suggestion (shared/src/severityKeywords.ts). Advisory only: never applied by itself.
  const suggestion = useMemo(() => {
    const serviceNames = serviceOptions.filter((o) => values.affectedServices?.includes(o.key)).map((o) => o.name);
    return scoreText([values.title, values.category, values.description ?? '', ...serviceNames].join(' '));
  }, [values.title, values.category, values.description, values.affectedServices, serviceOptions]);
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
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

  const handleSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    const found = validateNewEvent(values);
    const firstInvalid = (['title', 'category', 'location', 'occurredAt', 'severity'] as const).find((k) => found[k]);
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
    setSubmitting(true);
    try {
      await onSubmit(values);
    } finally {
      setSubmitting(false);
    }
  };

  const categories = values.category && !CATEGORIES.includes(values.category as never)
    ? [values.category, ...CATEGORIES]
    : [...CATEGORIES];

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
                placeholder="לדוגמה: מתקפת כופר על מערכת הגבייה"
                className={`${inputCls} h-11 border-line`}
              />
            </Field>

            <div className="grid gap-5 sm:grid-cols-2">
              <Field id={fid('category')} label="סוג תקיפה" required error={errors.category}>
                <select
                  id={fid('category')}
                  value={values.category}
                  onChange={(e) => set('category', e.target.value)}
                  aria-invalid={!!errors.category}
                  aria-describedby={errors.category ? `${fid('category')}-err` : undefined}
                  aria-required="true"
                  className={`${inputCls} h-11 border-line`}
                >
                  <option value="">בחירת סוג תקיפה…</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </Field>

              <Field id={fid('location')} label="מיקום" required error={errors.location}>
                <input
                  id={fid('location')}
                  value={values.location}
                  onChange={(e) => set('location', e.target.value)}
                  aria-invalid={!!errors.location}
                  aria-describedby={errors.location ? `${fid('location')}-err` : undefined}
                  aria-required="true"
                  placeholder="מערכת, מבנה או אתר"
                  className={`${inputCls} h-11 border-line`}
                />
              </Field>
            </div>

            {cityCenter && (
              // A group, not a <label>: a label would forward map clicks to its first input.
              <div role="group" aria-labelledby={fid('pin')}>
                <p id={fid('pin')} className="mb-1.5 text-sm font-medium text-ink">
                  מיקום מדויק על המפה <span className="font-normal text-muted">(לא חובה)</span>
                </p>
                <LocationPicker key={citySelect?.value ?? 'own-city'} center={cityCenter} value={values.pin ?? null} onChange={(p) => set('pin', p)} />
              </div>
            )}

            <Field id={fid('occurredAt')} label="מועד התקיפה" required error={errors.occurredAt}>
              <input
                id={fid('occurredAt')}
                type="datetime-local"
                dir="ltr"
                value={values.occurredAt}
                max={nowLocalDateTime()}
                onChange={(e) => set('occurredAt', e.target.value)}
                aria-invalid={!!errors.occurredAt}
                aria-describedby={`${fid('occurredAt')}-hint${errors.occurredAt ? ` ${fid('occurredAt')}-err` : ''}`}
                aria-required="true"
                className={`${inputCls} h-11 border-line text-start sm:max-w-64`}
              />
              <p id={`${fid('occurredAt')}-hint`} className="mt-1 text-xs text-muted">
                מתי התקיפה התחילה או זוהתה לראשונה. ברירת המחדל: עכשיו
              </p>
            </Field>

            <fieldset aria-describedby={errors.severity ? `${fid('severity')}-err` : undefined}>
              <legend className="mb-1.5 text-sm font-medium text-ink">
                רמת חומרה <span className="text-ember-ink" aria-hidden>*</span>
                <span className="sr-only">(חובה)</span>
              </legend>
              <div id={fid('severity')} tabIndex={-1} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {SEVERITIES.map((s) => {
                  const meta = SEVERITY_META[s];
                  const Icon = meta.icon;
                  const checked = values.severity === s;
                  return (
                    <label
                      key={s}
                      className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-sky-ink ${
                        checked ? meta.tag + ' ring-2 ring-current/25' : 'border-line bg-white text-muted hover:bg-paper'
                      }`}
                    >
                      <input
                        type="radio"
                        name={fid('severity-radio')}
                        value={s}
                        checked={checked}
                        onChange={() => set('severity', s as Severity)}
                        className="sr-only"
                      />
                      <Icon aria-hidden className="size-4" />
                      {meta.label}
                    </label>
                  );
                })}
              </div>
              {errors.severity && <ErrorText id={`${fid('severity')}-err`}>{errors.severity}</ErrorText>}
              <div aria-live="polite" className="mt-2 min-h-5">
                {suggestion.hits.length > 0 && (
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                    <Sparkles aria-hidden className="size-3.5" />
                    <span>
                      חומרה מוצעת:{' '}
                      <strong className={SEVERITY_META[suggestion.level].ink}>{SEVERITY_META[suggestion.level].label}</strong>
                      {' '}· בגלל: {suggestion.hits.slice(0, 4).map((h) => (h.weight < 0 ? `${h.term} (מוריד)` : h.term)).join(', ')}
                    </span>
                    {suggestion.level !== values.severity && (
                      <button
                        type="button"
                        onClick={() => set('severity', suggestion.level as Severity)}
                        className="rounded-md px-1.5 py-0.5 font-medium text-forest underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-sky-ink"
                      >
                        שימוש בהצעה
                      </button>
                    )}
                  </p>
                )}
              </div>
            </fieldset>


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
            </fieldset>

            <Field id={fid('description')} label="תיאור">
              <textarea
                id={fid('description')}
                value={values.description ?? ''}
                onChange={(e) => set('description', e.target.value)}
                rows={3}
                placeholder="מה ידוע כרגע, מה כבר נעשה ומה נדרש מהמפקד"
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

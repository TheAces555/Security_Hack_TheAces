import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { FilePlus, Link, Paperclip, X } from 'lucide-react';
import { CATEGORIES, SEVERITIES, SEVERITY_META, STATUSES, STATUS_META, UNASSIGNED_LABEL } from '../constants';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { DEPARTMENT_LIST } from '../mock/presets';
import type { EventStatus, IncomingReport, NewEventInput, Severity } from '../types';
import { validateNewEvent, type NewEventErrors } from '../utils/validation';

export type EventFormValues = Omit<NewEventInput, 'cityCode'>;

export interface ModalRequest {
  /** When set, the event is created from this report and the report is linked to it. */
  sourceReport?: IncomingReport;
  initial?: Partial<EventFormValues>;
}

interface Props {
  request: ModalRequest;
  onClose: () => void;
  onSubmit: (values: EventFormValues, sourceReport?: IncomingReport) => Promise<void>;
}

const EMPTY: EventFormValues = {
  title: '',
  category: '',
  severity: 'medium',
  status: 'received',
  location: '',
  description: '',
  deptCode: null,
  teamName: '',
  affectedServices: [],
  attachmentNames: [],
};

const inputCls =
  'w-full rounded-xl border bg-white px-3 text-sm text-ink placeholder:text-muted focus:outline-2 focus:outline-sky/60 aria-[invalid=true]:border-ember aria-[invalid=true]:bg-ember-soft/40';

export function AddEventModal({ request, onClose, onSubmit }: Props) {
  const [values, setValues] = useState<EventFormValues>(() => ({ ...EMPTY, ...request.initial }));
  const [errors, setErrors] = useState<NewEventErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [files, setFiles] = useState<string[]>([]);
  const [servicesText, setServicesText] = useState(() => (request.initial?.affectedServices ?? []).join(', '));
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
    const firstInvalid = (['title', 'category', 'severity', 'location'] as const).find((k) => found[k]);
    setErrors(found);
    if (firstInvalid) {
      dialogRef.current?.querySelector<HTMLElement>(`#${CSS.escape(fid(firstInvalid))}`)?.focus();
      return;
    }
    setSubmitting(true);
    try {
      const affectedServices = servicesText.split(/[,،]/).map((x) => x.trim()).filter(Boolean);
      await onSubmit({ ...values, affectedServices, attachmentNames: files }, request.sourceReport);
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
                {request.sourceReport ? 'אירוע חדש מדיווח נכנס' : 'הוספת אירוע'}
              </h2>
              <p id={fid('desc-h')} className="text-sm text-muted">
                האירוע ייכנס לטבלת האירועים הפעילים ויועבר לתיעדוף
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
            {request.sourceReport && (
              <div className="flex items-start gap-2 rounded-xl border border-sky bg-sky-soft p-3 text-sm text-sky-ink">
                <Link aria-hidden className="mt-0.5 size-4 shrink-0" />
                <p>
                  נוצר מדיווח של <strong>{request.sourceReport.sourceLabel}</strong>. הדיווח יקושר אוטומטית לאירוע
                  החדש.
                </p>
              </div>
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
            </fieldset>

            <div className="grid gap-5 sm:grid-cols-3">
              <Field id={fid('status')} label="סטטוס ראשוני">
                <select
                  id={fid('status')}
                  value={values.status}
                  onChange={(e) => set('status', e.target.value as EventStatus)}
                  className={`${inputCls} h-11 border-line`}
                >
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {STATUS_META[s].label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id={fid('dept')} label="גורם מטפל">
                <select
                  id={fid('dept')}
                  value={values.deptCode ?? ''}
                  onChange={(e) => set('deptCode', e.target.value || null)}
                  className={`${inputCls} h-11 border-line`}
                >
                  <option value="">{UNASSIGNED_LABEL}</option>
                  {DEPARTMENT_LIST.map((d) => (
                    <option key={d.code} value={d.code}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id={fid('team')} label="צוות אחראי">
                <input
                  id={fid('team')}
                  value={values.teamName ?? ''}
                  onChange={(e) => set('teamName', e.target.value)}
                  placeholder="לדוגמה: SOC עירוני"
                  className={`${inputCls} h-11 border-line`}
                />
              </Field>
            </div>

            <Field id={fid('services')} label="שירותים מושפעים">
              <input
                id={fid('services')}
                value={servicesText}
                onChange={(e) => setServicesText(e.target.value)}
                placeholder="לדוגמה: מוקד 106, תשלומים מקוונים"
                aria-describedby={`${fid('services')}-hint`}
                className={`${inputCls} h-11 border-line`}
              />
              <p id={`${fid('services')}-hint`} className="mt-1 text-xs text-muted">
                הפרדה בפסיקים. מה נפגע אצל התושבים, לא פרטים טכניים
              </p>
            </Field>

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

            <div>
              <span className="mb-1.5 block text-sm font-medium text-ink">צירוף תמונות או מסמכים</span>
              <label
                htmlFor={fid('files')}
                className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-forest/25 bg-white px-4 py-4 text-sm text-muted transition-colors hover:border-forest/50 hover:bg-sage-soft/50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-sky-ink"
              >
                <Paperclip aria-hidden className="size-4" />
                <span>
                  בחירת קבצים <span className="text-xs">(תצוגה בלבד, הקבצים אינם מועלים)</span>
                </span>
                <input
                  id={fid('files')}
                  type="file"
                  multiple
                  accept="image/*,.pdf,.doc,.docx"
                  className="sr-only"
                  onChange={(e) => {
                    const names = Array.from(e.target.files ?? []).map((f) => f.name);
                    setFiles((prev) => Array.from(new Set([...prev, ...names])));
                    e.target.value = '';
                  }}
                />
              </label>
              {files.length > 0 && (
                <ul className="mt-2 flex flex-wrap gap-2" aria-label="קבצים שנבחרו">
                  {files.map((name) => (
                    <li key={name} className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-xs text-ink ring-1 ring-line">
                      <bdi className="max-w-48 truncate">{name}</bdi>
                      <button
                        type="button"
                        aria-label={`הסרת הקובץ ${name}`}
                        onClick={() => setFiles((f) => f.filter((x) => x !== name))}
                        className="rounded p-0.5 text-muted hover:text-ember-ink focus-visible:outline-2 focus-visible:outline-sky-ink"
                      >
                        <X aria-hidden className="size-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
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
              {submitting ? 'יוצר אירוע…' : 'יצירת אירוע'}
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

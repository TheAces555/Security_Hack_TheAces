/**
 * City services: one list for the whole system, managed by the admin. The database copies it
 * into every city; each city keeps its own status for each service.
 */
import { useCallback, useEffect, useState } from "react";
import { SERVICE_NODE_TYPES, SERVICE_NODE_TYPE_HE, type AdminServices, type CatalogService, type ServiceNodeType } from "@ccc/shared";
import { toast } from "../../app/toast.tsx";
import { Button, EmptyState, Panel } from "../../app/ui.tsx";
import { api } from "../../lib/api.ts";
import { Num } from "../../lib/format.tsx";
import { ConfirmDelete, Dialog } from "./Dialog.tsx";
import { Field, FormError, inputCls, useSubmit } from "./form.tsx";

type Row = AdminServices["services"][number];
const CRITICALITY = [5, 4, 3, 2, 1] as const;
const CRITICALITY_HE: Record<number, string> = { 5: "5, חיוני לחיים", 4: "4, גבוהה מאוד", 3: "3, גבוהה", 2: "2, בינונית", 1: "1, נמוכה" };

export function ServicesTab() {
  const [data, setData] = useState<AdminServices | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [formKey, setFormKey] = useState(0);

  const reload = useCallback(async () => {
    try {
      setData(await api.get<AdminServices>("/admin/services"));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "טעינת השירותים נכשלה");
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);

  if (!data) return <p role={error ? "alert" : undefined} className={error ? "text-sm text-status-down" : "text-sm text-ink-3"}>{error ?? "טוען…"}</p>;

  const name = (key: string) => data.services.find((s) => s.key === key)?.name_he ?? key;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      <Panel title="שירותי העיר" action={<span className="text-xs text-ink-3"><Num>{data.services.length}</Num> שירותים, זהים בכל <Num>{data.city_count}</Num> הערים</span>}>
        {data.services.length === 0 ? (
          <EmptyState>אין שירותים. שירות שתוסיפו יופיע בכל הערים.</EmptyState>
        ) : (
          <ul>
            {data.services.map((s) => (
              <li key={s.id} className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-3 last:border-b-0">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{s.name_he}</p>
                  <p className="flex flex-wrap gap-x-4 text-xs text-ink-3">
                    <span>{SERVICE_NODE_TYPE_HE[s.type]}</span>
                    <span>קריטיות <Num>{s.criticality}</Num></span>
                    {s.backup_type && <span>גיבוי: {s.backup_type}{s.backup_minutes ? <> (<Num>{s.backup_minutes}</Num> דק׳)</> : null}</span>}
                  </p>
                  {s.depends_on.length > 0 && <p className="text-xs text-ink-3">תלוי ב: {s.depends_on.map(name).join(", ")}</p>}
                  {s.open_incidents > 0 && <p className="text-xs text-status-at-risk"><Num>{s.open_incidents}</Num> אירועים פתוחים משפיעים עליו</p>}
                </div>
                <div className="flex gap-1">
                  <Button className="h-7 px-2 text-xs" aria-label={`עריכת ${s.name_he}`} onClick={() => setEditing(s)}>
                    עריכה
                  </Button>
                  <Button variant="quiet" className="h-7 px-2 text-xs !text-status-down" aria-label={`מחיקת ${s.name_he}`} onClick={() => setDeleting(s)}>
                    מחיקה
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="הוספת שירות" className="self-start">
        <div className="p-4">
          <ServiceForm
            key={formKey}
            catalog={data.services}
            submitLabel="הוספת שירות לכל הערים"
            onSubmit={async (input) => {
              await api.post("/admin/services", input);
              toast(`השירות "${input.name_he}" נוסף לכל הערים`, { tone: "success" });
              await reload();
              setFormKey((k) => k + 1);
            }}
          />
        </div>
      </Panel>

      {editing && (
        <Dialog title={`עריכת ${editing.name_he}`} onClose={() => setEditing(null)}>
          <div className="max-h-[70vh] overflow-y-auto">
            <ServiceForm
              service={editing}
              catalog={data.services}
              submitLabel="שמירה בכל הערים"
              onCancel={() => setEditing(null)}
              onSubmit={async (input) => {
                await api.post(`/admin/services/${editing.id}`, input);
                toast("השירות עודכן בכל הערים", { tone: "success" });
                await reload();
                setEditing(null);
              }}
            />
          </div>
        </Dialog>
      )}
      {deleting && (
        <ConfirmDelete
          title={`למחוק את "${deleting.name_he}" מכל הערים?`}
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await api.post(`/admin/services/${deleting.id}/delete`);
            toast("השירות נמחק מכל הערים", { tone: "success" });
            await reload();
          }}
        >
          השירות יוסר מ-<Num>{data.city_count}</Num> ערים, כולל המצב שנשמר לו בכל עיר, ויוסר מהתלויות של שירותים אחרים. לא ניתן לבטל.
        </ConfirmDelete>
      )}
    </div>
  );
}

type ServiceInput = Omit<CatalogService, "id" | "key">;

function ServiceForm({
  service,
  catalog,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  service?: CatalogService;
  catalog: CatalogService[];
  submitLabel: string;
  onSubmit: (input: ServiceInput) => Promise<void>;
  onCancel?: () => void;
}) {
  const [nameHe, setNameHe] = useState(service?.name_he ?? "");
  const [type, setType] = useState<ServiceNodeType>(service?.type ?? "CRITICAL_SERVICE");
  const [criticality, setCriticality] = useState<CatalogService["criticality"]>(service?.criticality ?? 3);
  const [dependsOn, setDependsOn] = useState<string[]>(service?.depends_on ?? []);
  const [backupType, setBackupType] = useState(service?.backup_type ?? "");
  const [backupMinutes, setBackupMinutes] = useState(service?.backup_minutes?.toString() ?? "");
  const options = catalog.filter((s) => s.key !== service?.key);

  const { busy, error, submit } = useSubmit(async () => {
    await onSubmit({
      name_he: nameHe.trim(),
      type,
      criticality,
      depends_on: dependsOn,
      backup_type: backupType.trim() || null,
      backup_minutes: backupType.trim() && backupMinutes !== "" ? Number(backupMinutes) : null,
    });
  });

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="שם השירות">
        <input required minLength={2} maxLength={120} value={nameHe} onChange={(e) => setNameHe(e.target.value)} className={inputCls} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="סוג">
          <select value={type} onChange={(e) => setType(e.target.value as ServiceNodeType)} className={inputCls}>
            {SERVICE_NODE_TYPES.map((t) => (
              <option key={t} value={t}>
                {SERVICE_NODE_TYPE_HE[t]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="קריטיות">
          <select value={criticality} onChange={(e) => setCriticality(Number(e.target.value) as CatalogService["criticality"])} className={inputCls}>
            {CRITICALITY.map((c) => (
              <option key={c} value={c}>
                {CRITICALITY_HE[c]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {options.length > 0 && (
        <fieldset className="flex flex-col gap-1.5 text-sm">
          <legend className="mb-1.5 text-ink-2">תלוי בשירותים</legend>
          <div className="grid max-h-36 gap-1.5 overflow-y-auto rounded-md border border-line p-2 sm:grid-cols-2">
            {options.map((s) => (
              <label key={s.key} className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={dependsOn.includes(s.key)}
                  onChange={(e) => setDependsOn((d) => (e.target.checked ? [...d, s.key] : d.filter((k) => k !== s.key)))}
                  className="size-4 accent-[var(--color-green-ink)]"
                />
                {s.name_he}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="סוג גיבוי (רשות)">
          <input maxLength={80} value={backupType} onChange={(e) => setBackupType(e.target.value)} placeholder="למשל: גנרטור" className={inputCls} />
        </Field>
        <Field label="דקות גיבוי (רשות)">
          <input type="number" min={0} disabled={!backupType.trim()} value={backupMinutes} onChange={(e) => setBackupMinutes(e.target.value)} className={inputCls} />
        </Field>
      </div>
      {service && <p className="text-xs text-ink-3">המצב של השירות בכל עיר לא משתנה. גם דקות הגיבוי שנותרו בעיר קיימת לא משתנות.</p>}
      <FormError error={error} />
      <div className="flex justify-end gap-2">
        {onCancel && <Button onClick={onCancel}>ביטול</Button>}
        <Button type="submit" variant="primary" disabled={busy} className={onCancel ? "" : "w-full"}>
          {busy ? "שומר…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}

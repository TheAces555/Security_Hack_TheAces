/**
 * System administration screen (/admin). OWNER: foundation.
 * Cities, agencies (with city authorisations and API keys) and user accounts.
 * Secrets (temporary passwords, API keys) are shown once and never stored in the browser.
 */
import clsx from "clsx";
import { Check, Copy } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  AGENCY_CATEGORIES,
  AGENCY_CATEGORY_HE,
  ROLE_HE,
  type AdminAgency,
  type AdminOverview,
  type AgencyCategory,
  type CreatedUserResponse,
  type IssuedKeyResponse,
  type Role,
} from "@ccc/shared";
import { toast } from "../../app/toast.tsx";
import { Button, EmptyState, Panel } from "../../app/ui.tsx";
import { api } from "../../lib/api.ts";
import { Num, formatDateTime } from "../../lib/format.tsx";
import { CenterPicker } from "./CenterPicker.tsx";

type Tab = "cities" | "agencies" | "users";
const TABS: { id: Tab; label: string }[] = [
  { id: "cities", label: "ערים" },
  { id: "agencies", label: "גופים" },
  { id: "users", label: "משתמשים" },
];

interface Secret {
  title: string;
  value: string;
  note: string;
}

export function AdminPage() {
  const [tab, setTab] = useState<Tab>("cities");
  const [data, setData] = useState<AdminOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [secret, setSecret] = useState<Secret | null>(null);

  const reload = useCallback(async () => {
    try {
      setData(await api.get<AdminOverview>("/admin/overview"));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "הטעינה נכשלה");
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5 p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">ניהול מערכת</h1>
          <p className="mt-0.5 text-sm text-ink-2">הקמת ערים וגופים, הרשאות דיווח ופתיחת משתמשים</p>
        </div>
        <div role="tablist" aria-label="ניהול" className="flex rounded-md border border-line bg-surface p-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={clsx("rounded-sm px-4 py-1.5 text-sm transition-colors", tab === t.id ? "bg-ink text-paper" : "text-ink-2 hover:text-ink")}
            >
              {t.label}
              {data && <Num className="ms-2 text-xs opacity-70">{t.id === "cities" ? data.cities.length : t.id === "agencies" ? data.agencies.length : data.users.length}</Num>}
            </button>
          ))}
        </div>
      </div>

      {secret && <SecretBox secret={secret} onClose={() => setSecret(null)} />}
      {error && <p role="alert" className="text-sm text-status-down">{error}</p>}
      {!data ? (
        <p className="text-sm text-ink-3">טוען…</p>
      ) : tab === "cities" ? (
        <CitiesTab data={data} reload={reload} />
      ) : tab === "agencies" ? (
        <AgenciesTab data={data} reload={reload} showSecret={setSecret} />
      ) : (
        <UsersTab data={data} reload={reload} showSecret={setSecret} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// One-time secret
// ---------------------------------------------------------------------------

function SecretBox({ secret, onClose }: { secret: Secret; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div role="alert" className="rounded-lg border border-brown/40 bg-surface p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="font-medium">{secret.title}</p>
          <p className="mt-0.5 text-sm text-ink-2">{secret.note}</p>
          <code dir="ltr" className="mt-3 block select-all break-all rounded-md bg-sunken px-3 py-2 text-start font-mono text-sm">
            {secret.value}
          </code>
        </div>
        <div className="flex shrink-0 flex-col gap-2">
          <Button
            onClick={() => {
              void navigator.clipboard.writeText(secret.value);
              setCopied(true);
            }}
          >
            {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
            {copied ? "הועתק" : "העתקה"}
          </Button>
          <Button variant="quiet" onClick={onClose}>
            שמרתי, אפשר לסגור
          </Button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Form helpers
// ---------------------------------------------------------------------------

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="text-ink-2">{label}</span>
      {children}
      {hint && <span className="text-xs text-ink-3">{hint}</span>}
    </label>
  );
}

const inputCls = "h-9 rounded-md border border-line-strong bg-surface px-3 text-ink focus:border-green-ink focus:outline-none";

function useSubmit(fn: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "הפעולה נכשלה");
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, submit };
}

function FormError({ error }: { error: string | null }) {
  return error ? <p role="alert" className="text-sm text-status-down">{error}</p> : null;
}

// ---------------------------------------------------------------------------
// Cities
// ---------------------------------------------------------------------------

function CitiesTab({ data, reload }: { data: AdminOverview; reload: () => Promise<void> }) {
  const [name, setName] = useState("");
  const [center, setCenter] = useState<{ lat: number; lng: number } | null>(null);
  const [zoom, setZoom] = useState(13);
  const { busy, error, submit } = useSubmit(async () => {
    if (!center) throw new Error("יש לבחור את מרכז העיר במפה");
    const city = await api.post<{ city_code: string; name_he: string }>("/admin/cities", { name_he: name, center_lat: center.lat, center_lng: center.lng, default_zoom: zoom });
    toast(`העיר ${city.name_he} הוקמה עם המזהה ${city.city_code}`, { tone: "success" });
    setName("");
    setCenter(null);
    await reload();
  });

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      <Panel title="ערים במערכת">
        {data.cities.length === 0 ? (
          <EmptyState>עדיין לא הוקמו ערים. המזהה של העיר הראשונה יהיה 0000000001.</EmptyState>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-xs text-ink-3">
              <tr className="border-b border-line">
                <th className="px-4 py-2 text-start font-normal">מזהה</th>
                <th className="px-4 py-2 text-start font-normal">עיר</th>
                <th className="px-4 py-2 text-start font-normal">משתמשים</th>
                <th className="px-4 py-2 text-start font-normal">גופים מורשים</th>
              </tr>
            </thead>
            <tbody>
              {data.cities.map((c) => (
                <tr key={c.id} className="border-b border-line last:border-b-0">
                  <td className="px-4 py-2.5"><Num className="font-mono text-ink-2">{c.city_code}</Num></td>
                  <td className="px-4 py-2.5 font-medium">{c.name_he}</td>
                  <td className="px-4 py-2.5"><Num>{c.user_count}</Num></td>
                  <td className="px-4 py-2.5"><Num>{c.agency_count}</Num></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      <Panel title="הקמת עיר">
        <form onSubmit={submit} className="flex flex-col gap-4 p-4">
          <Field label="שם העיר">
            <input required minLength={2} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
          </Field>
          <Field label="מרכז העיר" hint="לחיצה על המפה קובעת את נקודת המרכז של מפת העיר">
            <div className="h-56 overflow-hidden rounded-md border border-line-strong">
              <CenterPicker value={center} zoom={zoom} onChange={setCenter} onZoom={setZoom} />
            </div>
            {center && (
              <span className="text-xs text-ink-3">
                <Num>{center.lat.toFixed(4)}, {center.lng.toFixed(4)}</Num>, זום <Num>{zoom}</Num>
              </span>
            )}
          </Field>
          <p className="text-xs text-ink-3">המזהה נקבע אוטומטית לפי סדר ההקמה, ולא ניתן לשנות אותו.</p>
          <FormError error={error} />
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? "מקים…" : "הקמת עיר"}
          </Button>
        </form>
      </Panel>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Agencies
// ---------------------------------------------------------------------------

function AgenciesTab({ data, reload, showSecret }: { data: AdminOverview; reload: () => Promise<void>; showSecret: (s: Secret) => void }) {
  const [name, setName] = useState("");
  const [category, setCategory] = useState<AgencyCategory>("SECUR");
  const [selected, setSelected] = useState<string | null>(null);
  const nextCode = useMemo(() => {
    const used = data.agencies.filter((a) => a.category === category).map((a) => Number(a.agency_code.slice(5)));
    return category + String(used.length ? Math.max(...used) + 1 : 0).padStart(5, "0");
  }, [data.agencies, category]);

  const { busy, error, submit } = useSubmit(async () => {
    const a = await api.post<{ agency_code: string; id: string }>("/admin/agencies", { name_he: name, category });
    toast(`הגוף הוקם עם המזהה ${a.agency_code}`, { tone: "success" });
    setName("");
    setSelected(a.id);
    await reload();
  });

  const agency = data.agencies.find((a) => a.id === selected) ?? null;

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      <Panel title="גופים במערכת">
        {data.agencies.length === 0 ? (
          <EmptyState>עדיין לא הוקמו גופים</EmptyState>
        ) : (
          <ul>
            {data.agencies.map((a) => (
              <li key={a.id} className="border-b border-line last:border-b-0">
                <button
                  type="button"
                  onClick={() => setSelected(a.id === selected ? null : a.id)}
                  className={clsx("grid w-full grid-cols-[8.5rem_1fr_auto] items-center gap-3 px-4 py-2.5 text-start text-sm transition-colors", a.id === selected ? "bg-green-wash" : "hover:bg-sunken")}
                >
                  <Num className="font-mono text-ink-2">{a.agency_code}</Num>
                  <span>
                    <span className="font-medium">{a.name_he}</span>
                    <span className="ms-2 text-xs text-ink-3">{AGENCY_CATEGORY_HE[a.category]}</span>
                    {!a.active && <span className="ms-2 text-xs text-status-down">מושבת</span>}
                  </span>
                  <span className="text-xs text-ink-3">
                    <Num>{a.city_ids.length}</Num> ערים, <Num>{a.user_count}</Num> משתמשים
                  </span>
                </button>
                {a.id === selected && agency && <AgencyDetails agency={agency} data={data} reload={reload} showSecret={showSecret} />}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="הקמת גוף">
        <form onSubmit={submit} className="flex flex-col gap-4 p-4">
          <Field label="שם הגוף">
            <input required minLength={2} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
          </Field>
          <Field label="קטגוריה" hint="5 האותיות של המזהה נקבעות לפי הקטגוריה">
            <select value={category} onChange={(e) => setCategory(e.target.value as AgencyCategory)} className={inputCls}>
              {AGENCY_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {AGENCY_CATEGORY_HE[c]} ({c})
                </option>
              ))}
            </select>
          </Field>
          <p className="text-sm text-ink-2">
            המזהה שיינתן: <Num className="font-mono font-medium text-ink">{nextCode}</Num>
          </p>
          <FormError error={error} />
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? "מקים…" : "הקמת גוף"}
          </Button>
        </form>
      </Panel>
    </div>
  );
}

function AgencyDetails({ agency, data, reload, showSecret }: { agency: AdminAgency; data: AdminOverview; reload: () => Promise<void>; showSecret: (s: Secret) => void }) {
  const [cityIds, setCityIds] = useState<string[]>(agency.city_ids);
  const [label, setLabel] = useState("");
  const keys = data.keys.filter((k) => k.agency_id === agency.id);
  const dirty = cityIds.length !== agency.city_ids.length || cityIds.some((c) => !agency.city_ids.includes(c));

  const access = useSubmit(async () => {
    await api.post(`/admin/agencies/${agency.id}/access`, { city_ids: cityIds });
    toast("הרשאות הדיווח עודכנו", { tone: "success" });
    await reload();
  });
  const issue = useSubmit(async () => {
    const r = await api.post<IssuedKeyResponse>(`/admin/agencies/${agency.id}/keys`, { label });
    showSecret({ title: `מפתח API ל${agency.name_he}`, value: r.plaintext, note: "המפתח מוצג פעם אחת בלבד. העבירו אותו לגוף בערוץ מאובטח." });
    setLabel("");
    await reload();
  });

  async function revoke(id: string) {
    await api.post(`/admin/keys/${id}/revoke`);
    toast("המפתח בוטל", { tone: "success" });
    await reload();
  }
  async function toggleActive() {
    await api.post(`/admin/agencies/${agency.id}`, { active: !agency.active });
    await reload();
  }

  return (
    <div className="flex flex-col gap-5 border-t border-line bg-paper px-4 py-4">
      <form onSubmit={access.submit} className="flex flex-col gap-2">
        <p className="text-sm font-medium">ערים שהגוף רשאי לדווח אליהן</p>
        {data.cities.length === 0 ? (
          <p className="text-sm text-ink-3">עדיין אין ערים במערכת</p>
        ) : (
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {data.cities.map((c) => (
              <label key={c.id} className="inline-flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={cityIds.includes(c.id)}
                  onChange={(e) => setCityIds((ids) => (e.target.checked ? [...ids, c.id] : ids.filter((x) => x !== c.id)))}
                  className="size-4 accent-[var(--color-green-ink)]"
                />
                {c.name_he} <Num className="text-xs text-ink-3">{c.city_code}</Num>
              </label>
            ))}
          </div>
        )}
        <FormError error={access.error} />
        {dirty && (
          <Button type="submit" className="self-start" disabled={access.busy}>
            שמירת הרשאות
          </Button>
        )}
      </form>

      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">מפתחות API</p>
        {keys.length === 0 && <p className="text-sm text-ink-3">אין מפתחות</p>}
        {keys.map((k) => (
          <div key={k.id} className="flex items-center justify-between gap-3 text-sm">
            <span className={clsx(k.revoked && "text-ink-3 line-through")}>{k.label}</span>
            <span className="text-xs text-ink-3">
              {k.revoked ? "בוטל" : k.last_used_at ? <>שימוש אחרון <Num>{formatDateTime(k.last_used_at)}</Num></> : "לא נעשה בו שימוש"}
            </span>
            {!k.revoked && (
              <Button variant="quiet" className="h-7 px-2 text-xs" onClick={() => void revoke(k.id)}>
                ביטול
              </Button>
            )}
          </div>
        ))}
        <form onSubmit={issue.submit} className="flex items-end gap-2">
          <Field label="שם למפתח חדש">
            <input required value={label} onChange={(e) => setLabel(e.target.value)} placeholder="למשל: מערכת הדיווח הראשית" className={inputCls} />
          </Field>
          <Button type="submit" disabled={issue.busy}>
            הנפקת מפתח
          </Button>
        </form>
        <FormError error={issue.error} />
      </div>

      <Button variant="quiet" className="self-start text-xs" onClick={() => void toggleActive()}>
        {agency.active ? "השבתת הגוף (חוסם דיווחים ומשתמשים)" : "הפעלת הגוף מחדש"}
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

const CREATABLE_ROLES: Role[] = ["city_commander", "city_operator", "agency_user", "admin"];

function UsersTab({ data, reload, showSecret }: { data: AdminOverview; reload: () => Promise<void>; showSecret: (s: Secret) => void }) {
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<Role>("city_commander");
  const [orgId, setOrgId] = useState("");
  const needsCity = role === "city_commander" || role === "city_operator";
  const needsAgency = role === "agency_user";

  const org = (u: { city_id: string | null; agency_id: string | null }) => {
    if (u.city_id) {
      const c = data.cities.find((x) => x.id === u.city_id);
      return c ? `${c.name_he} (${c.city_code})` : "";
    }
    if (u.agency_id) {
      const a = data.agencies.find((x) => x.id === u.agency_id);
      return a ? `${a.name_he} (${a.agency_code})` : "";
    }
    return "כל המערכת";
  };

  const { busy, error, submit } = useSubmit(async () => {
    if ((needsCity || needsAgency) && !orgId) throw new Error(needsCity ? "יש לבחור עיר" : "יש לבחור גוף");
    const r = await api.post<CreatedUserResponse>("/admin/users", {
      email,
      full_name: fullName,
      role,
      city_id: needsCity ? orgId : null,
      agency_id: needsAgency ? orgId : null,
    });
    showSecret({ title: `סיסמה זמנית ל-${r.user.email}`, value: r.temporaryPassword, note: "הסיסמה מוצגת פעם אחת בלבד. מסרו אותה למשתמש בערוץ מאובטח." });
    setEmail("");
    setFullName("");
    await reload();
  });

  async function act(path: string, body: unknown, done: string, secretFor?: string) {
    try {
      const r = await api.post<{ temporaryPassword?: string }>(path, body);
      if (r.temporaryPassword && secretFor) showSecret({ title: `סיסמה זמנית חדשה ל-${secretFor}`, value: r.temporaryPassword, note: "מוצגת פעם אחת בלבד." });
      else toast(done, { tone: "success" });
      await reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : "הפעולה נכשלה", { tone: "error" });
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      <Panel title="משתמשים">
        <table className="w-full text-sm">
          <thead className="text-xs text-ink-3">
            <tr className="border-b border-line">
              <th className="px-4 py-2 text-start font-normal">משתמש</th>
              <th className="px-4 py-2 text-start font-normal">תפקיד ושיוך</th>
              <th className="px-4 py-2 text-start font-normal" />
            </tr>
          </thead>
          <tbody>
            {data.users.map((u) => (
              <tr key={u.user_id} className="border-b border-line last:border-b-0">
                <td className="px-4 py-2.5">
                  <p className={clsx("font-medium", u.banned && "text-ink-3 line-through")}>{u.full_name}</p>
                  <p dir="ltr" className="text-end text-xs text-ink-3">{u.email}</p>
                </td>
                <td className="px-4 py-2.5">
                  <p>{ROLE_HE[u.role]}</p>
                  <p className="text-xs text-ink-3">{org(u)}</p>
                </td>
                <td className="px-4 py-2.5 text-end">
                  <div className="flex justify-end gap-1">
                    <Button variant="quiet" className="h-7 px-2 text-xs" onClick={() => void act(`/admin/users/${u.user_id}/reset-password`, {}, "", u.email ?? "")}>
                      איפוס סיסמה
                    </Button>
                    <Button variant="quiet" className="h-7 px-2 text-xs" onClick={() => void act(`/admin/users/${u.user_id}/disable`, { disabled: !u.banned }, u.banned ? "המשתמש הופעל" : "המשתמש הושבת")}>
                      {u.banned ? "הפעלה" : "השבתה"}
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>

      <Panel title="פתיחת משתמש">
        <form onSubmit={submit} className="flex flex-col gap-4 p-4">
          <Field label="שם מלא">
            <input required minLength={2} value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputCls} />
          </Field>
          <Field label="אימייל">
            <input required type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} className={clsx(inputCls, "text-start")} />
          </Field>
          <Field label="תפקיד">
            <select
              value={role}
              onChange={(e) => {
                setRole(e.target.value as Role);
                setOrgId("");
              }}
              className={inputCls}
            >
              {CREATABLE_ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_HE[r]}
                </option>
              ))}
            </select>
          </Field>
          {needsCity && (
            <Field label="עיר">
              <select required value={orgId} onChange={(e) => setOrgId(e.target.value)} className={inputCls}>
                <option value="">בחירת עיר</option>
                {data.cities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name_he} ({c.city_code})
                  </option>
                ))}
              </select>
            </Field>
          )}
          {needsAgency && (
            <Field label="גוף">
              <select required value={orgId} onChange={(e) => setOrgId(e.target.value)} className={inputCls}>
                <option value="">בחירת גוף</option>
                {data.agencies.filter((a) => a.active).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name_he} ({a.agency_code})
                  </option>
                ))}
              </select>
            </Field>
          )}
          <p className="text-xs text-ink-3">המערכת יוצרת סיסמה זמנית ומציגה אותה פעם אחת.</p>
          <FormError error={error} />
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? "פותח…" : "פתיחת משתמש"}
          </Button>
        </form>
      </Panel>
    </div>
  );
}

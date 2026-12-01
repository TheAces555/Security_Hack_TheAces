import { useEffect, useState } from "react";
import type { AdminCity, AdminCityContents } from "@ccc/shared";
import { toast } from "../../app/toast.tsx";
import { Button } from "../../app/ui.tsx";
import { api } from "../../lib/api.ts";
import { Num } from "../../lib/format.tsx";
import { Dialog } from "./Dialog.tsx";
import { Field, FormError, inputCls, useSubmit } from "./form.tsx";

/** Deletes a city with everything in it, after showing exactly what will go and asking for the city code. */
export function DeleteCity({ city, onClose, reload }: { city: AdminCity; onClose: () => void; reload: () => Promise<void> }) {
  const [contents, setContents] = useState<AdminCityContents | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const matches = typed.trim() === city.city_code;

  useEffect(() => {
    api
      .get<AdminCityContents>(`/admin/cities/${city.id}/contents`)
      .then(setContents)
      .catch((e: unknown) => setLoadError(e instanceof Error ? e.message : "טעינת תוכן העיר נכשלה"));
  }, [city.id]);

  const { busy, error, submit } = useSubmit(async () => {
    if (!matches) throw new Error("המזהה שהוקלד לא תואם למזהה העיר");
    await api.post(`/admin/cities/${city.id}/purge`, { confirm_code: typed.trim() });
    toast(`העיר ${city.name_he} נמחקה`, { tone: "success" });
    await reload();
    onClose();
  });

  const rows = contents
    ? [
        ["משתמשים", contents.users.length],
        ["דיווחים", contents.reports],
        ["אירועים", contents.incidents],
        ["משימות", contents.tasks],
        ["שירותי עיר", contents.services],
        ["משאבים", contents.resources],
      ]
    : [];

  return (
    <Dialog title={`למחוק את ${city.name_he} (${city.city_code}) עם כל התוכן?`} onClose={onClose}>
      {!contents ? (
        <>
          <p className={loadError ? "text-sm text-status-down" : "text-sm text-ink-3"}>{loadError ?? "בודק מה יש בעיר…"}</p>
          <div className="flex justify-end">
            <Button onClick={onClose}>ביטול</Button>
          </div>
        </>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4">
          <p className="text-sm text-ink-2">אלה יימחקו לצמיתות, יחד עם ציר הזמן והרשאות הדיווח של העיר. לא ניתן לבטל.</p>
          <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-md border border-line bg-line">
            {rows.map(([label, value]) => (
              <div key={label} className="bg-surface px-3 py-2">
                <dd className="text-lg font-semibold leading-tight">
                  <Num>{value}</Num>
                </dd>
                <dt className="text-xs text-ink-3">{label}</dt>
              </div>
            ))}
          </dl>
          {contents.users.length > 0 && (
            <div className="text-sm">
              <p className="text-ink-2">החשבונות שיימחקו:</p>
              <ul className="mt-1 max-h-28 overflow-y-auto">
                {contents.users.map((u) => (
                  <li key={u.email ?? u.full_name}>
                    {u.full_name} <bdi dir="ltr" className="text-xs text-ink-3">{u.email}</bdi>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <Field label={`כדי לאשר, הקלידו את מזהה העיר: ${city.city_code}`}>
            <input autoFocus inputMode="numeric" dir="ltr" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} className={`${inputCls} text-start font-mono`} />
          </Field>
          <FormError error={error} />
          <div className="flex justify-end gap-2">
            <Button onClick={onClose}>ביטול</Button>
            <Button type="submit" variant="primary" className="!bg-status-down" disabled={!matches || busy}>
              {busy ? "מוחק…" : "מחיקת העיר וכל התוכן"}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

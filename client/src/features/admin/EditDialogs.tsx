import { useState } from "react";
import { ROLES, ROLE_HE, type AdminAgency, type AdminCity, type AdminOverview, type AdminUser, type Role } from "@ccc/shared";
import { toast } from "../../app/toast.tsx";
import { Button } from "../../app/ui.tsx";
import { api } from "../../lib/api.ts";
import { Num } from "../../lib/format.tsx";
import { CenterPicker } from "./CenterPicker.tsx";
import { Dialog } from "./Dialog.tsx";
import { Field, FormError, inputCls, useSubmit } from "./form.tsx";

interface Common {
  onClose: () => void;
  reload: () => Promise<void>;
}

function Actions({ busy, onClose }: { busy: boolean; onClose: () => void }) {
  return (
    <div className="flex justify-end gap-2">
      <Button onClick={onClose}>ביטול</Button>
      <Button type="submit" variant="primary" disabled={busy}>
        {busy ? "שומר…" : "שמירת שינויים"}
      </Button>
    </div>
  );
}

export function EditCity({ city, onClose, reload }: Common & { city: AdminCity }) {
  const [name, setName] = useState(city.name_he);
  const [center, setCenter] = useState({ lat: city.center_lat, lng: city.center_lng });
  const [zoom, setZoom] = useState(city.default_zoom);
  const { busy, error, submit } = useSubmit(async () => {
    await api.post(`/admin/cities/${city.id}`, { name_he: name, center_lat: center.lat, center_lng: center.lng, default_zoom: Math.min(18, Math.max(8, zoom)) });
    toast("העיר עודכנה", { tone: "success" });
    await reload();
    onClose();
  });
  return (
    <Dialog title={`עריכת עיר ${city.city_code}`} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="שם העיר">
          <input required minLength={2} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
        </Field>
        <Field label="מרכז העיר" hint="לחיצה על המפה משנה את נקודת המרכז. המזהה לא משתנה.">
          <div className="h-56 overflow-hidden rounded-md border border-line-strong">
            <CenterPicker value={center} initial={{ ...center, zoom: city.default_zoom }} onChange={setCenter} onZoom={setZoom} />
          </div>
          <span className="text-xs text-ink-3">
            <Num>
              {center.lat.toFixed(4)}, {center.lng.toFixed(4)}
            </Num>
          </span>
        </Field>
        <FormError error={error} />
        <Actions busy={busy} onClose={onClose} />
      </form>
    </Dialog>
  );
}

export function EditAgency({ agency, onClose, reload }: Common & { agency: AdminAgency }) {
  const [name, setName] = useState(agency.name_he);
  const { busy, error, submit } = useSubmit(async () => {
    await api.post(`/admin/agencies/${agency.id}`, { name_he: name });
    toast("שם הגוף עודכן", { tone: "success" });
    await reload();
    onClose();
  });
  return (
    <Dialog title={`עריכת גוף ${agency.agency_code}`} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="שם הגוף" hint="המזהה והקטגוריה לא משתנים.">
          <input required minLength={2} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
        </Field>
        <FormError error={error} />
        <Actions busy={busy} onClose={onClose} />
      </form>
    </Dialog>
  );
}

export function EditUser({ user, data, onClose, reload }: Common & { user: AdminUser; data: AdminOverview }) {
  const [fullName, setFullName] = useState(user.full_name);
  const [email, setEmail] = useState(user.email ?? "");
  const [role, setRole] = useState<Role>(user.role);
  const [orgId, setOrgId] = useState(user.city_id ?? user.agency_id ?? "");
  const needsCity = role === "city_commander" || role === "city_operator";
  const needsAgency = role === "agency_user";

  const { busy, error, submit } = useSubmit(async () => {
    if ((needsCity || needsAgency) && !orgId) throw new Error(needsCity ? "יש לבחור עיר" : "יש לבחור גוף");
    await api.post(`/admin/users/${user.user_id}`, {
      full_name: fullName,
      email,
      role,
      city_id: needsCity ? orgId : null,
      agency_id: needsAgency ? orgId : null,
    });
    toast("המשתמש עודכן", { tone: "success" });
    await reload();
    onClose();
  });

  return (
    <Dialog title="עריכת משתמש" onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="שם מלא">
          <input required minLength={2} value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputCls} />
        </Field>
        <Field label="אימייל" hint="משמש לכניסה למערכת">
          <input required type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} className={`${inputCls} text-start`} />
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
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_HE[r]}
              </option>
            ))}
          </select>
        </Field>
        {(needsCity || needsAgency) && (
          <Field label={needsCity ? "עיר" : "גוף"}>
            <select required value={orgId} onChange={(e) => setOrgId(e.target.value)} className={inputCls}>
              <option value="">{needsCity ? "בחירת עיר" : "בחירת גוף"}</option>
              {needsCity
                ? data.cities.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name_he} ({c.city_code})
                    </option>
                  ))
                : data.agencies.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name_he} ({a.agency_code})
                    </option>
                  ))}
            </select>
          </Field>
        )}
        <FormError error={error} />
        <Actions busy={busy} onClose={onClose} />
      </form>
    </Dialog>
  );
}

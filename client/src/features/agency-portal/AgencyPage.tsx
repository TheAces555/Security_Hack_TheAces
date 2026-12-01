import { useEffect, useState } from "react";
import { DOMAIN_HE, type Report } from "@ccc/shared";
import { useAuth } from "../../app/auth.ts";
import { EmptyState, PageHeader, Panel } from "../../app/ui.tsx";
import { Num, formatDateTime } from "../../lib/format.tsx";
import { supabase } from "../../lib/supabase.ts";

/** Placeholder for the agency portal (Team A). RLS returns only this agency's own reports. */
export function AgencyPage() {
  const me = useAuth((s) => s.me);
  const [reports, setReports] = useState<Report[] | null>(null);
  const [cities, setCities] = useState<{ city_code: string; name_he: string }[]>([]);

  useEffect(() => {
    void supabase.from("reports").select("*").order("occurred_at", { ascending: false }).limit(50).then(({ data }) => setReports((data as Report[]) ?? []));
    void supabase.from("cities").select("city_code, name_he").then(({ data }) => setCities(data ?? []));
  }, []);

  return (
    <div className="flex flex-col gap-5 p-6">
      <PageHeader title={`דיווח לעירייה – ${me?.agency?.name_he ?? ""}`} owner="צוות A" />
      <p className="text-sm text-ink-2">
        ערים שהרשו לכם לדווח: {cities.map((c) => <span key={c.city_code} className="me-3">{c.name_he} (<Num>{c.city_code}</Num>)</span>)}
      </p>
      <Panel title="הדיווחים שלכם">
        {reports === null ? (
          <EmptyState>טוען…</EmptyState>
        ) : reports.length === 0 ? (
          <EmptyState>עדיין לא נשלחו דיווחים</EmptyState>
        ) : (
          <ul>
            {reports.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 last:border-b-0">
                <span>{r.title_he}</span>
                <span className="text-xs text-ink-3">{DOMAIN_HE[r.domain]}, <Num>{formatDateTime(r.occurred_at)}</Num></span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

import "leaflet/dist/leaflet.css";
import { useEffect, useMemo, useState } from "react";
import { CircleMarker, MapContainer, Popup, TileLayer } from "react-leaflet";
import { REPORTED_SEVERITY_HE, type AgencyCityOption, type ReportSeverity } from "@ccc/shared";
import { EmptyState } from "../../app/ui.tsx";
import { formatDateTime } from "../../lib/format.tsx";
import { supabase } from "../../lib/supabase.ts";

/** Severity ramp from the app's one-hue risk colours (light → dark); the popup always names the level too. */
const SEVERITY_HEX: Record<ReportSeverity, string> = { 1: "#d48f72", 2: "#d48f72", 3: "#c4643f", 4: "#a3402a", 5: "#76271b" };
const UNKNOWN_HEX = "#8a8f8c";

interface MapReport {
  id: string;
  title_he: string;
  reported_severity: ReportSeverity | null;
  lat: number;
  lng: number;
  created_at: string;
  cities: { city_code: string } | null;
}

/**
 * The agency's own located reports on a city map (RLS returns only this agency's reports).
 * `reloadKey` refetches after the board changes (a new report, a poll).
 */
export function ReportsMap({ city, reloadKey }: { city: AgencyCityOption | null; reloadKey: unknown }) {
  const [reports, setReports] = useState<MapReport[] | null>(null);

  useEffect(() => {
    let live = true;
    void supabase
      .from("reports")
      .select("id, title_he, reported_severity, lat, lng, created_at, cities(city_code)")
      .not("lat", "is", null)
      .not("lng", "is", null)
      .order("created_at", { ascending: false })
      .limit(200)
      .then(({ data }) => live && setReports((data as unknown as MapReport[]) ?? []));
    return () => {
      live = false;
    };
  }, [reloadKey]);

  const inCity = useMemo(() => (city && reports ? reports.filter((r) => r.cities?.city_code === city.cityCode) : []), [reports, city]);

  if (!city) return <EmptyState>אין עדיין עיר זמינה להצגה במפה</EmptyState>;
  return (
    <div className="flex flex-col">
      {/* `isolate` contains Leaflet's z-indexes (400–1000) so the map can't cover the report form popup (z-50). */}
      <div dir="ltr" className="isolate h-64 overflow-hidden">
        <MapContainer key={city.cityCode} center={[city.center.lat, city.center.lng]} zoom={city.center.zoom} className="size-full" scrollWheelZoom={false}>
          <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' maxZoom={19} />
          {inCity.map((r) => (
            <CircleMarker
              key={r.id}
              center={[r.lat, r.lng]}
              radius={8}
              pathOptions={{ color: "#ffffff", weight: 2, fillColor: r.reported_severity ? SEVERITY_HEX[r.reported_severity] : UNKNOWN_HEX, fillOpacity: 0.85 }}
            >
              <Popup>
                <div dir="rtl" className="text-start">
                  <strong>{r.title_he}</strong>
                  <br />
                  חומרה: {r.reported_severity ? REPORTED_SEVERITY_HE[r.reported_severity] : "לא צוינה"} · <bdi>{formatDateTime(r.created_at)}</bdi>
                </div>
              </Popup>
            </CircleMarker>
          ))}
        </MapContainer>
      </div>
      <p className="border-t border-line px-3 py-1.5 text-xs text-ink-3" aria-live="polite">
        {reports === null ? "טוען…" : inCity.length === 0 ? `אין דיווחים עם מיקום ב${city.nameHe}` : `${inCity.length} דיווחים עם מיקום ב${city.nameHe}`}
      </p>
    </div>
  );
}

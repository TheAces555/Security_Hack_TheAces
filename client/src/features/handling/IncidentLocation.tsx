import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { MapPin } from "lucide-react";
import { useEffect, useMemo } from "react";
import { CircleMarker, MapContainer, Marker, TileLayer, Tooltip, useMap } from "react-leaflet";
import { SERVICE_STATUS_HE, type Incident, type Report, type ServiceStatus, type SourceChannel } from "@ccc/shared";
import { useCityStore } from "../../app/store.ts";
import { EmptyState, Panel } from "../../app/ui.tsx";
import { formatTime } from "../../lib/format.tsx";

const SOURCE_SHORT: Record<SourceChannel, string> = { PORTAL: "גוף חיצוני", API: "גוף חיצוני", SIMULATOR: "סימולטור", MANUAL: "עירייה" };
const STATUS_HEX: Record<ServiceStatus, string> = { OK: "#5e8457", RECOVERING: "#3b6b85", DEGRADED: "#b8861b", AT_RISK: "#c4643f", DOWN: "#76271b" };

/** Numbered pin, so the map and the list below it can be matched. */
const pin = (n: number) =>
  L.divIcon({
    className: "",
    html: `<div style="width:26px;height:26px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#76271b;border:2px solid #fff;box-shadow:0 2px 6px rgb(0 0 0/.35);display:grid;place-items:center"><span style="transform:rotate(45deg);color:#fff;font:600 12px/1 system-ui">${n}</span></div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 26],
  });

type Located = Report & { lat: number; lng: number };
const hasPoint = (r: Report): r is Located => r.lat != null && r.lng != null;

function FitTo({ points, fallback }: { points: [number, number][]; fallback: [number, number] }) {
  const map = useMap();
  const key = points.map((p) => p.join(",")).join("|");
  useEffect(() => {
    if (points.length === 0) map.setView(fallback, map.getZoom());
    else if (points.length === 1) map.setView(points[0]!, 16);
    else map.fitBounds(L.latLngBounds(points), { padding: [28, 28], maxZoom: 16 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return null;
}

/** Where the incident is: the points reporters pinned, and the affected services for context. */
export function IncidentLocationPanel({ incident }: { incident: Incident }) {
  const { reports, serviceNodes, city } = useCityStore();

  const own = useMemo(() => reports.filter((r) => r.incident_id === incident.id && !r.is_duplicate).sort((a, b) => a.occurred_at.localeCompare(b.occurred_at)), [reports, incident.id]);
  const located = own.filter(hasPoint);
  const namedOnly = own.filter((r) => !hasPoint(r) && r.area_name);
  const services = serviceNodes.filter((n) => incident.affected_service_keys.includes(n.key));

  // Frame the reported points; with none, frame the affected services; else the city centre.
  const framePoints: [number, number][] = located.length ? located.map((r) => [r.lat, r.lng]) : services.map((n) => [n.lat, n.lng]);
  const fallback: [number, number] = city ? [city.center_lat, city.center_lng] : [31.5, 34.9];

  return (
    <Panel title="מיקום האירוע">
      <div dir="ltr" className="h-64 border-b border-line sm:h-72">
        <MapContainer center={fallback} zoom={city?.default_zoom ?? 13} className="size-full" scrollWheelZoom={false}>
          <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' maxZoom={19} />
          <FitTo points={framePoints} fallback={fallback} />
          {services.map((n) => (
            <CircleMarker key={n.id} center={[n.lat, n.lng]} radius={6} pathOptions={{ color: "#ffffff", weight: 2, fillColor: STATUS_HEX[n.status], fillOpacity: 1 }}>
              <Tooltip direction="top">
                <span dir="rtl">
                  {n.name_he} · {SERVICE_STATUS_HE[n.status]}
                </span>
              </Tooltip>
            </CircleMarker>
          ))}
          {located.map((r, i) => (
            <Marker key={r.id} position={[r.lat, r.lng]} icon={pin(i + 1)} keyboard={false}>
              <Tooltip direction="top" offset={[0, -24]}>
                <span dir="rtl">
                  {r.title_he}
                  {r.area_name ? ` · ${r.area_name}` : ""}
                </span>
              </Tooltip>
            </Marker>
          ))}
        </MapContainer>
      </div>

      {located.length === 0 && namedOnly.length === 0 ? (
        <EmptyState>המדווחים לא ציינו מיקום מדויק{services.length ? ". על המפה: השירותים המושפעים" : ""}</EmptyState>
      ) : (
        <ol>
          {located.map((r, i) => (
            <li key={r.id} className="flex items-start gap-3 border-b border-line px-4 py-2.5 last:border-b-0">
              <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-risk-critical text-[11px] font-semibold text-white">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink [overflow-wrap:anywhere]">{r.area_name || r.title_he}</p>
                <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-ink-3">
                  {r.area_name && <span className="[overflow-wrap:anywhere]">{r.title_he}</span>}
                  <span>
                    {SOURCE_SHORT[r.source_channel]} · <bdi>{formatTime(r.occurred_at)}</bdi>
                  </span>
                  <bdi dir="ltr">
                    {r.lat.toFixed(5)}, {r.lng.toFixed(5)}
                  </bdi>
                </p>
              </div>
              <a
                href={`https://www.google.com/maps?q=${r.lat},${r.lng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 text-xs font-medium text-green-ink underline-offset-2 hover:underline"
              >
                פתיחה במפות
              </a>
            </li>
          ))}
          {namedOnly.map((r) => (
            <li key={r.id} className="flex items-start gap-3 border-b border-line px-4 py-2.5 last:border-b-0">
              <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-ink-3" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-ink [overflow-wrap:anywhere]">{r.area_name}</p>
                <p className="mt-0.5 text-xs text-ink-3">
                  {r.title_he} · אזור בלבד, ללא נקודה על המפה
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

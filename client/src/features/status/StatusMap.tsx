import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect } from "react";
import { CircleMarker, MapContainer, TileLayer, useMap } from "react-leaflet";
import { directRiskServiceKeys, type City, type Incident, type IncidentRiskResult, type Report, type RiskDisplayLevel, type ServiceNode } from "@ccc/shared";

export type MapSeverity = RiskDisplayLevel;

/** Same hues as the status screen, with a neutral colour for missing scores. */
export const SEVERITY_HEX: Record<MapSeverity, string> = { critical: "#c8442c", high: "#e07b39", medium: "#9a7656", low: "#6fa3c0", unknown: "#6b7770" };
const SEVERITY_RADIUS: Record<MapSeverity, number> = { critical: 18, high: 15, medium: 12, low: 10, unknown: 10 };

export interface PlacedIncident {
  incident: Incident;
  severity: MapSeverity;
  rank: number | null;
  at: [number, number];
  /** true when the point comes from a reported location, false when it is the first affected service. */
  reported: boolean;
}

/**
 * Where to draw an incident: the average of its reports' pinned locations when any reporter gave one,
 * else its first affected service on the map. null when neither exists.
 */
export function placeIncident(i: Incident, reports: Report[], nodeByKey: Map<string, ServiceNode>, risk: IncidentRiskResult | undefined): PlacedIncident | null {
  const pins = reports.filter((r) => r.incident_id === i.id && !r.is_duplicate && r.lat != null && r.lng != null);
  const severity = risk?.band ?? "unknown";
  const rank = risk?.rank ?? null;
  if (pins.length) {
    const lat = pins.reduce((s, r) => s + r.lat!, 0) / pins.length;
    const lng = pins.reduce((s, r) => s + r.lng!, 0) / pins.length;
    return { incident: i, severity, rank, at: [lat, lng], reported: true };
  }
  const anchor = directRiskServiceKeys(risk).map((k) => nodeByKey.get(k)).find(Boolean);
  return anchor ? { incident: i, severity, rank, at: [anchor.lat, anchor.lng], reported: false } : null;
}

/** Re-frames the map on the visible incidents whenever the filter changes. */
function FitToIncidents({ points, fitKey, fallback }: { points: [number, number][]; fitKey: string; fallback: { center: [number, number]; zoom: number } }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 0) map.setView(fallback.center, fallback.zoom);
    else if (points.length === 1) map.setView(points[0]!, Math.max(map.getZoom(), 15));
    else map.fitBounds(L.latLngBounds(points), { padding: [48, 48], maxZoom: 15 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);
  return null;
}

/**
 * City map: open incidents as rings coloured and sized by severity, on a quiet base map without labels
 * (Esri Light Gray Canvas base, which carries no labels and needs no key; faded further in status.css).
 */
export function StatusMap({ city, placed, fitKey, onSelect }: { city: City; placed: PlacedIncident[]; fitKey: string; onSelect: (p: PlacedIncident) => void }) {
  return (
    <MapContainer center={[city.center_lat, city.center_lng]} zoom={city.default_zoom} className="st-map size-full" scrollWheelZoom>
      <TileLayer
        url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}"
        attribution="Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors"
        maxNativeZoom={16}
        maxZoom={18}
      />
      <FitToIncidents points={placed.map((p) => p.at)} fitKey={fitKey} fallback={{ center: [city.center_lat, city.center_lng], zoom: city.default_zoom }} />
      {/* Lower severities first so critical rings sit on top. */}
      {[...placed].sort((a, b) => (b.rank ?? Number.MAX_SAFE_INTEGER) - (a.rank ?? Number.MAX_SAFE_INTEGER)).map((p) => (
        <CircleMarker
          key={p.incident.id}
          center={p.at}
          radius={SEVERITY_RADIUS[p.severity]}
          bubblingMouseEvents={false}
          eventHandlers={{ click: () => onSelect(p) }}
          pathOptions={{ color: SEVERITY_HEX[p.severity], weight: 3, fillColor: SEVERITY_HEX[p.severity], fillOpacity: 0.22, dashArray: p.reported ? undefined : "4 4" }}
        />
      ))}
    </MapContainer>
  );
}

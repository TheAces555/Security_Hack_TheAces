import "leaflet/dist/leaflet.css";
import { CircleMarker, MapContainer, Popup, TileLayer } from "react-leaflet";
import { SERVICE_STATUS_HE, type City, type Incident, type ServiceNode, type ServiceStatus } from "@ccc/shared";
import { incidentPath } from "../../app/nav.ts";
import { Link } from "react-router";
import { riskLevel } from "@ccc/shared";

const STATUS_HEX: Record<ServiceStatus, string> = {
  OK: "#5e8457",
  RECOVERING: "#3b6b85",
  DEGRADED: "#b8861b",
  AT_RISK: "#c4643f",
  DOWN: "#76271b",
};
const RISK_HEX = { critical: "#76271b", high: "#a3402a", medium: "#c4643f", low: "#d48f72" } as const;

/** Placeholder map (Team A owns the real one). Service nodes as small dots, incidents as larger rings. */
export function StatusMap({ city, nodes, incidents }: { city: City; nodes: ServiceNode[]; incidents: Incident[] }) {
  const nodeByKey = new Map(nodes.map((n) => [n.key, n]));
  return (
    <MapContainer center={[city.center_lat, city.center_lng]} zoom={city.default_zoom} className="size-full" scrollWheelZoom>
      <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' maxZoom={19} />
      {nodes.map((n) => (
        <CircleMarker key={n.id} center={[n.lat, n.lng]} radius={6} pathOptions={{ color: "#ffffff", weight: 2, fillColor: STATUS_HEX[n.status], fillOpacity: 1 }}>
          <Popup>
            <strong>{n.name_he}</strong>
            <br />
            {SERVICE_STATUS_HE[n.status]}
          </Popup>
        </CircleMarker>
      ))}
      {incidents.map((i) => {
        const anchor = i.affected_service_keys.map((k) => nodeByKey.get(k)).find(Boolean);
        if (!anchor) return null;
        return (
          <CircleMarker key={i.id} center={[anchor.lat, anchor.lng]} radius={16} pathOptions={{ color: RISK_HEX[riskLevel(i.risk_score)], weight: 3, fillOpacity: 0.08 }}>
            <Popup>
              <strong>{i.title_he}</strong>
              <br />
              <Link to={incidentPath(i.id)}>לטיפול באירוע</Link>
            </Popup>
          </CircleMarker>
        );
      })}
    </MapContainer>
  );
}

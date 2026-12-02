import "leaflet/dist/leaflet.css";
import { CircleMarker, MapContainer, Popup, TileLayer, useMapEvents } from "react-leaflet";

function ClickToPick({ onChange }: { onChange: (p: { lat: number; lng: number }) => void }) {
  useMapEvents({ click: (e) => onChange({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  title: string;
  colorHex: string;
}

/** City map: the agency's own past reports as coloured rings, a click marks the new report's location. */
export function LocationPicker({
  center,
  value,
  onChange,
  markers = [],
}: {
  center: { lat: number; lng: number; zoom: number };
  value: { lat: number; lng: number } | null;
  onChange: (p: { lat: number; lng: number }) => void;
  markers?: MapMarker[];
}) {
  return (
    <MapContainer center={[center.lat, center.lng]} zoom={center.zoom} className="size-full" scrollWheelZoom>
      <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' maxZoom={19} />
      <ClickToPick onChange={onChange} />
      {markers.map((m) => (
        <CircleMarker key={m.id} center={[m.lat, m.lng]} radius={9} pathOptions={{ color: "#ffffff", weight: 2, fillColor: m.colorHex, fillOpacity: 0.85 }}>
          <Popup>{m.title}</Popup>
        </CircleMarker>
      ))}
      {value && <CircleMarker center={[value.lat, value.lng]} radius={8} pathOptions={{ color: "#ffffff", weight: 3, fillColor: "#26332d", fillOpacity: 1 }} />}
    </MapContainer>
  );
}

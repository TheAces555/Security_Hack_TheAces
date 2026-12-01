import "leaflet/dist/leaflet.css";
import { CircleMarker, MapContainer, TileLayer, useMapEvents } from "react-leaflet";

/** Israel's centre; the admin zooms to the city and clicks its centre. */
const ISRAEL = { lat: 31.4, lng: 34.9 };

function ClickHandler({ onChange, onZoom }: { onChange: (p: { lat: number; lng: number }) => void; onZoom: (z: number) => void }) {
  const map = useMapEvents({
    click: (e) => onChange({ lat: e.latlng.lat, lng: e.latlng.lng }),
    zoomend: () => onZoom(map.getZoom()),
  });
  return null;
}

export function CenterPicker({ value, initial, onChange, onZoom }: { value: { lat: number; lng: number } | null; zoom?: number; initial?: { lat: number; lng: number; zoom: number }; onChange: (p: { lat: number; lng: number }) => void; onZoom: (z: number) => void }) {
  return (
    <MapContainer center={initial ? [initial.lat, initial.lng] : [ISRAEL.lat, ISRAEL.lng]} zoom={initial?.zoom ?? 7} className="size-full" scrollWheelZoom>
      <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' maxZoom={19} />
      <ClickHandler onChange={onChange} onZoom={onZoom} />
      {value && <CircleMarker center={[value.lat, value.lng]} radius={7} pathOptions={{ color: "#ffffff", weight: 2, fillColor: "#4f6b49", fillOpacity: 1 }} />}
    </MapContainer>
  );
}

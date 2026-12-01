import "leaflet/dist/leaflet.css";
import { CircleMarker, MapContainer, TileLayer, useMapEvents } from "react-leaflet";

function ClickToPick({ onChange }: { onChange: (p: { lat: number; lng: number }) => void }) {
  useMapEvents({ click: (e) => onChange({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

/** City map; a click marks where the incident is. */
export function LocationPicker({
  center,
  value,
  onChange,
}: {
  center: { lat: number; lng: number; zoom: number };
  value: { lat: number; lng: number } | null;
  onChange: (p: { lat: number; lng: number }) => void;
}) {
  return (
    <MapContainer center={[center.lat, center.lng]} zoom={center.zoom} className="size-full" scrollWheelZoom>
      <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' maxZoom={19} />
      <ClickToPick onChange={onChange} />
      {value && <CircleMarker center={[value.lat, value.lng]} radius={8} pathOptions={{ color: "#ffffff", weight: 2, fillColor: "#76271b", fillOpacity: 1 }} />}
    </MapContainer>
  );
}

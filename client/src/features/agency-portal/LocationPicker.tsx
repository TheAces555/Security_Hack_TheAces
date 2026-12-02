import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { Crosshair, LocateFixed } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Circle, MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { distanceKm, parseCoordinates, type LatLng } from "./geo.ts";


/** Street level: close enough to put the pin on a specific building or junction. */
const PRECISE_ZOOM = 17;
/** Points further than this from the city centre get a warning (not blocked: incidents can be just outside). */
const FAR_KM = 25;

const PIN = L.divIcon({
  className: "",
  html: '<div style="width:22px;height:22px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#76271b;border:2px solid #fff;box-shadow:0 2px 6px rgb(0 0 0 / .35)"></div>',
  iconSize: [22, 22],
  iconAnchor: [11, 22],
});

const round = (n: number) => Math.round(n * 1e6) / 1e6;
const point = (p: LatLng): LatLng => ({ lat: round(p.lat), lng: round(p.lng) });

function ClickToPick({ onPick }: { onPick: (p: LatLng) => void }) {
  useMapEvents({ click: (e) => onPick(e.latlng) });
  return null;
}

/** Moves the map to `target` whenever `seq` changes (a pick from GPS, typed coordinates or a first click). */
function FlyTo({ target, seq }: { target: LatLng | null; seq: number }) {
  const map = useMap();
  useEffect(() => {
    if (target && seq > 0) map.setView([target.lat, target.lng], Math.max(map.getZoom(), PRECISE_ZOOM));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq]);
  return null;
}

/**
 * City map for the agency report form. Click to drop a pin (the first click zooms to street level),
 * drag the pin to refine it, use the device location, or paste coordinates / a maps link.
 */
export function LocationPicker({
  center,
  value,
  onChange,
}: {
  center: { lat: number; lng: number; zoom: number };
  value: LatLng | null;
  onChange: (p: LatLng | null) => void;
}) {
  const [flySeq, setFlySeq] = useState(0);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [locating, setLocating] = useState(false);
  const [coords, setCoords] = useState("");
  const [note, setNote] = useState<string | null>(null);

  const far = useMemo(() => (value ? distanceKm(value, center) : 0), [value, center]);

  const set = (p: LatLng, opts: { fly?: boolean; accuracyM?: number } = {}) => {
    onChange(point(p));
    setAccuracy(opts.accuracyM ?? null);
    setNote(null);
    if (opts.fly) setFlySeq((n) => n + 1);
  };

  const locate = () => {
    if (!("geolocation" in navigator)) return setNote("הדפדפן לא תומך באיתור מיקום");
    setLocating(true);
    setNote(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        set({ lat: pos.coords.latitude, lng: pos.coords.longitude }, { fly: true, accuracyM: pos.coords.accuracy });
      },
      (err) => {
        setLocating(false);
        setNote(err.code === err.PERMISSION_DENIED ? "לא ניתנה הרשאה לאיתור מיקום. אפשר לסמן על המפה או להזין נקודות ציון." : "לא הצלחנו לאתר את המיקום. נסו שוב או סמנו על המפה.");
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 },
    );
  };

  const applyCoords = () => {
    const p = parseCoordinates(coords);
    if (!p) return setNote("לא זוהו נקודות ציון. דוגמה: 31.2518, 34.7913");
    set(p, { fly: true });
    setCoords("");
  };

  return (
    <div className="flex flex-col gap-2">
      <div dir="ltr" className="relative h-72 overflow-hidden rounded-md border border-line-strong sm:h-80 [&_.leaflet-container]:cursor-crosshair">
        <MapContainer center={[center.lat, center.lng]} zoom={center.zoom} className="size-full" scrollWheelZoom>
          <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' maxZoom={19} />
          <ClickToPick onPick={(p) => set(p, { fly: !value })} />
          <FlyTo target={value} seq={flySeq} />
          {value && accuracy != null && <Circle center={[value.lat, value.lng]} radius={accuracy} pathOptions={{ color: "#3f6d8a", weight: 1, fillOpacity: 0.1 }} />}
          {value && (
            <Marker
              position={[value.lat, value.lng]}
              icon={PIN}
              draggable
              keyboard={false}
              eventHandlers={{ dragend: (e) => set((e.target as L.Marker).getLatLng()) }}
            />
          )}
        </MapContainer>
        <button
          type="button"
          onClick={locate}
          disabled={locating}
          className="absolute right-2.5 top-2.5 z-[1000] inline-flex h-8 items-center gap-1.5 rounded-md border border-line-strong bg-surface px-2.5 text-xs font-medium text-ink shadow-sm hover:bg-sunken disabled:opacity-60"
          dir="rtl"
        >
          <LocateFixed aria-hidden className="size-3.5" />
          {locating ? "מאתר…" : "המיקום שלי"}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <label className="sr-only" htmlFor="coords-input">
          נקודות ציון או קישור למפה
        </label>
        <input
          id="coords-input"
          dir="ltr"
          value={coords}
          onChange={(e) => setCoords(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              applyCoords();
            }
          }}
          placeholder="31.2518, 34.7913 או קישור מגוגל מפות"
          className="h-8 min-w-0 flex-1 basis-56 rounded-md border border-line-strong bg-surface px-2 text-start text-xs text-ink placeholder:text-ink-3 focus:border-green-ink focus:outline-none"
        />
        <button type="button" onClick={applyCoords} disabled={!coords.trim()} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line-strong bg-surface px-2.5 font-medium text-ink hover:bg-sunken disabled:opacity-50">
          <Crosshair aria-hidden className="size-3.5" />
          סימון
        </button>
      </div>

      <p className="text-xs text-ink-3" aria-live="polite">
        {note ? (
          <span className="text-status-down">{note}</span>
        ) : value ? (
          <>
            נבחר מיקום: <bdi dir="ltr">{value.lat.toFixed(5)}, {value.lng.toFixed(5)}</bdi>
            {accuracy != null && <> · דיוק של כ־{Math.round(accuracy)} מ׳</>} · אפשר לגרור את הסיכה לדיוק{" "}
            <button type="button" className="underline" onClick={() => onChange(null)}>
              ניקוי
            </button>
            {far > FAR_KM && <span className="mt-1 block text-status-degraded">המיקום רחוק כ־{Math.round(far)} ק״מ ממרכז העיר. ודאו שזו הנקודה הנכונה.</span>}
          </>
        ) : (
          "לחיצה על המפה מסמנת את מיקום האירוע ומקרבת לרמת רחוב"
        )}
      </p>
    </div>
  );
}

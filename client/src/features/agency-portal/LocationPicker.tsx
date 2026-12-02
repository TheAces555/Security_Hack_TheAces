import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { LocateFixed, MapPin } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { AttributionControl, MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";

export interface LatLng {
  lat: number;
  lng: number;
}

/** How far you can zoom in. The basemap has real tiles only to TILE_MAX_ZOOM; past it they are enlarged. */
const MAX_ZOOM = 18;
const TILE_MAX_ZOOM = 16;
/** The first pin (tap or GPS) zooms here: the closest level with real tiles. */
const PIN_ZOOM = 16;
const MIN_ZOOM = 12;
/** The map can't be panned further than this from the city centre, so it never loads far-away tiles. */
const BOUNDS_KM = 15;

// Esri "Light Gray Canvas": soft grey roads, no buildings or points of interest, no key needed, and tiles
// about half the size of standard OSM tiles. A general view of the area, not a street map.
const TILES = "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}";
const ATTRIBUTION = '&copy; Esri &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

// Pure CSS pin: no image to download.
const PIN = L.divIcon({
  className: "",
  html: '<div style="width:22px;height:22px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#76271b;border:2px solid #fff;box-shadow:0 2px 6px rgb(0 0 0 / .35)"></div>',
  iconSize: [22, 22],
  iconAnchor: [11, 22],
});

const round = (n: number) => Math.round(n * 1e6) / 1e6;
const point = (p: LatLng): LatLng => ({ lat: round(p.lat), lng: round(p.lng) });

function boundsAround(c: LatLng): L.LatLngBoundsExpression {
  const dLat = BOUNDS_KM / 111;
  const dLng = BOUNDS_KM / (111 * Math.cos((c.lat * Math.PI) / 180));
  return [
    [c.lat - dLat, c.lng - dLng],
    [c.lat + dLat, c.lng + dLng],
  ];
}

function ClickToPick({ onPick }: { onPick: (p: LatLng) => void }) {
  useMapEvents({ click: (e) => onPick(e.latlng) });
  return null;
}

/** Moves the map to `target` whenever `seq` changes (a GPS fix or the first click). */
function FlyTo({ target, seq }: { target: LatLng | null; seq: number }) {
  const map = useMap();
  useEffect(() => {
    if (target && seq > 0) map.setView([target.lat, target.lng], Math.max(map.getZoom(), PIN_ZOOM), { animate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq]);
  return null;
}

/**
 * Lite location picker for the report form. Nothing map-related loads until the user opens it; then a small,
 * animation-free map of the city: tap to drop a pin, drag it to refine, or use the device location.
 * Hiding it, closing the form or changing city unmounts the map and frees it.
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
  const [open, setOpen] = useState(false);
  const [flySeq, setFlySeq] = useState(0);
  const [locating, setLocating] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const bounds = useMemo(() => boundsAround(center), [center]);

  const set = (p: LatLng, fly = false) => {
    onChange(point(p));
    setNote(null);
    if (fly) setFlySeq((n) => n + 1);
  };

  const locate = () => {
    if (!("geolocation" in navigator)) return setNote("הדפדפן לא תומך באיתור מיקום");
    setLocating(true);
    setNote(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setOpen(true);
        set({ lat: pos.coords.latitude, lng: pos.coords.longitude }, true);
      },
      (err) => {
        setLocating(false);
        setNote(err.code === err.PERMISSION_DENIED ? "לא ניתנה הרשאה לאיתור מיקום. אפשר לסמן על המפה." : "לא הצלחנו לאתר את המיקום. נסו שוב או סמנו על המפה.");
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 },
    );
  };

  const btn =
    "inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 text-xs font-medium text-ink shadow-sm transition-colors hover:border-forest/50 hover:text-forest disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-sky-ink";

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className={btn}>
          <MapPin aria-hidden className="size-3.5" />
          {open ? "הסתרת המפה" : value ? "שינוי המיקום על המפה" : "סימון על המפה"}
        </button>
        <button type="button" onClick={locate} disabled={locating} className={btn}>
          <LocateFixed aria-hidden className="size-3.5" />
          {locating ? "מאתר…" : "המיקום שלי"}
        </button>
      </div>

      {open && (
        <div dir="ltr" className="isolate h-48 overflow-hidden rounded-xl border border-line [&_.leaflet-container]:cursor-crosshair">
          <MapContainer
            center={value ? [value.lat, value.lng] : [center.lat, center.lng]}
            zoom={value ? PIN_ZOOM : Math.min(Math.max(center.zoom, MIN_ZOOM), MAX_ZOOM)}
            minZoom={MIN_ZOOM}
            maxZoom={MAX_ZOOM}
            maxBounds={bounds}
            maxBoundsViscosity={1}
            zoomAnimation={false}
            fadeAnimation={false}
            markerZoomAnimation={false}
            scrollWheelZoom={false}
            attributionControl={false}
            className="size-full bg-paper"
          >
            <TileLayer url={TILES} attribution={ATTRIBUTION} maxZoom={MAX_ZOOM} maxNativeZoom={TILE_MAX_ZOOM} keepBuffer={1} updateWhenIdle updateWhenZooming={false} />
            {/* One short credit line, without Leaflet's own prefix. */}
            <AttributionControl prefix={false} />
            <ClickToPick onPick={(p) => set(p, !value)} />
            <FlyTo target={value} seq={flySeq} />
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
        </div>
      )}

      <p className="text-xs text-muted" aria-live="polite">
        {note ? (
          <span className="text-ember-ink">{note}</span>
        ) : value ? (
          <>
            נבחר מיקום: <bdi dir="ltr">{value.lat.toFixed(5)}, {value.lng.toFixed(5)}</bdi>
            {open && " · אפשר לגרור את הסיכה לדיוק"}{" "}
            <button type="button" className="underline underline-offset-2" onClick={() => onChange(null)}>
              ניקוי
            </button>
          </>
        ) : open ? (
          "לחיצה על המפה מסמנת את מיקום האירוע"
        ) : null}
      </p>
    </div>
  );
}

/** Location helpers for the agency report form. Pure: no map, no DOM. */

export interface LatLng {
  lat: number;
  lng: number;
}

/** Distance in km (haversine). */
export function distanceKm(a: LatLng, b: LatLng) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Reads "31.2518, 34.7913", "31.2518 34.7913" or a Google/OSM maps link ("@31.25,34.79", "q=31.25,34.79",
 * "mlat=31.25&mlon=34.79"). Returns null when it is not a valid point.
 */
export function parseCoordinates(text: string): LatLng | null {
  const t = text.trim();
  const osm = /mlat=(-?\d+(?:\.\d+)?).*?mlon=(-?\d+(?:\.\d+)?)/.exec(t);
  const m = osm ?? /(?:@|[?&](?:q|query|ll)=)?(-?\d{1,2}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)/.exec(t);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

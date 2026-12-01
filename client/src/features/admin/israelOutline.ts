/**
 * A hand-simplified outline for a schematic overview map, as [lat, lng].
 * It is only a backdrop for placing city markers: not a survey map, and not a statement about borders.
 */
export const OUTLINE: [number, number][] = [
  [33.09, 35.1], [32.93, 35.07], [32.83, 34.96], [32.62, 34.92], [32.4, 34.87], [32.16, 34.8], [32.08, 34.76],
  [31.9, 34.68], [31.8, 34.63], [31.66, 34.55], [31.52, 34.43], [31.3, 34.22], [31.22, 34.27], [30.95, 34.38],
  [30.5, 34.54], [29.98, 34.74], [29.5, 34.9], [29.55, 34.98], [29.9, 35.07], [30.4, 35.16], [30.95, 35.4],
  [31.3, 35.45], [31.76, 35.55], [32.1, 35.55], [32.5, 35.57], [32.71, 35.57], [32.74, 35.75], [32.95, 35.88],
  [33.25, 35.82], [33.29, 35.62], [33.09, 35.5], [33.06, 35.3],
];

export const LAKES: [number, number][][] = [
  // Sea of Galilee
  [[32.9, 35.6], [32.86, 35.65], [32.76, 35.65], [32.7, 35.58], [32.78, 35.54], [32.87, 35.55]],
  // Dead Sea
  [[31.76, 35.5], [31.74, 35.58], [31.5, 35.58], [31.28, 35.5], [31.05, 35.46], [31.0, 35.4], [31.12, 35.38], [31.35, 35.4], [31.55, 35.45]],
];

/** Equirectangular projection; longitude is scaled by cos(31.5°) so shapes keep their proportions. */
const BOUNDS = { north: 33.45, south: 29.35, west: 33.75, east: 36.25 };
const LNG_SCALE = Math.cos((31.5 * Math.PI) / 180);
export const MAP_HEIGHT = 900;
const PX_PER_DEG = MAP_HEIGHT / (BOUNDS.north - BOUNDS.south);
export const MAP_WIDTH = Math.round((BOUNDS.east - BOUNDS.west) * LNG_SCALE * PX_PER_DEG);

export function project(lat: number, lng: number): { x: number; y: number } {
  return { x: (lng - BOUNDS.west) * LNG_SCALE * PX_PER_DEG, y: (BOUNDS.north - lat) * PX_PER_DEG };
}

export const toPath = (points: [number, number][]) =>
  points.map(([lat, lng], i) => `${i ? "L" : "M"}${project(lat, lng).x.toFixed(1)} ${project(lat, lng).y.toFixed(1)}`).join(" ") + " Z";

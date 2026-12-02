import clsx from "clsx";
import { RECENT_WINDOW_HOURS, type SituationCity } from "@ccc/shared";
import { LAKES, MAP_HEIGHT, MAP_WIDTH, OUTLINE, project, toPath } from "./israelOutline.ts";

const LABEL_GAP = 34;
/** Rough width of one character of a 15px label, used to keep names inside the map. */
const CHAR_PX = 8.2;

const fit = (name: string, maxChars: number) => (name.length > maxChars ? `${name.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…` : name);

/** Puts each label beside its marker and pushes overlapping labels down, so nearby cities stay readable. */
function layout(cities: SituationCity[]) {
  const placed = cities.map((c) => ({ city: c, ...project(c.center_lat, c.center_lng) })).sort((a, b) => a.y - b.y || a.city.city_code.localeCompare(b.city.city_code));
  let lastY = -Infinity;
  return placed.map((p) => {
    const labelY = Math.max(p.y, lastY + LABEL_GAP);
    lastY = labelY;
    return { ...p, labelY };
  });
}

/**
 * Static schematic map in the app's colours. A city is highlighted red when it is a "hotspot":
 * it opened incidents in the last few hours and is the busiest or above the average.
 */
export function CountryMap({ cities, selectedId, onSelect }: { cities: SituationCity[]; selectedId: string | null; onSelect: (id: string) => void }) {
  const markers = layout(cities);
  // Hotspots are drawn last so their highlight sits on top.
  const drawOrder = [...markers].sort((a, b) => Number(a.city.hotspot) - Number(b.city.hotspot));
  const labelX = project(31.5, 35.98).x;
  const maxChars = Math.floor((MAP_WIDTH - labelX - 6) / CHAR_PX);

  return (
    <svg viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} className="h-full w-full" role="group" aria-label="מפת הערים במערכת" direction="ltr">
      <rect width={MAP_WIDTH} height={MAP_HEIGHT} className="fill-sunken" />
      {/* Sea west of the coast */}
      <path d={toPath([[36, 29], [36, 35.2], ...OUTLINE.slice(0, 13), [31.1, 33.8], [31.15, 33], [30.9, 29]])} className="fill-sky-wash" />
      <path d={toPath(OUTLINE)} className="fill-surface stroke-green" strokeWidth={2.5} strokeLinejoin="round" />
      {LAKES.map((lake, i) => (
        <path key={i} d={toPath(lake)} className="fill-sky stroke-sky-ink/30" strokeWidth={1} />
      ))}

      {drawOrder.map(({ city, x, y, labelY }) => {
        const selected = city.id === selectedId;
        const open = city.handling.untreated + city.handling.in_progress;
        const radius = 7 + Math.min(city.recent_count, 10) * 1.2;
        const summary = `${city.name_he} ${city.city_code}: ${city.recent_count} אירועים ב-${RECENT_WINDOW_HOURS} השעות האחרונות, ${open} פתוחים${city.hotspot ? ". מוקד פעילות" : ""}`;
        return (
          <g
            key={city.id}
            role="button"
            tabIndex={0}
            aria-label={summary}
            aria-pressed={selected}
            onClick={() => onSelect(city.id)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelect(city.id);
              }
            }}
            className="group cursor-pointer outline-none"
          >
            <title>{summary}</title>
            {/* Generous invisible hit area around the marker. */}
            <circle cx={x} cy={y} r={radius + 10} fill="transparent" data-testid={`city-${city.city_code}`} />
            {city.hotspot && (
              <>
                <circle cx={x} cy={y} r={radius + 18} className="hotspot-pulse fill-alert/15 stroke-alert" strokeWidth={1.5} />
                <circle cx={x} cy={y} r={radius + 8} className="fill-alert/25" />
              </>
            )}
            <line x1={x} y1={y} x2={labelX - 6} y2={labelY} className={city.hotspot ? "stroke-alert/60" : "stroke-line-strong"} strokeWidth={1} />
            <circle
              cx={x}
              cy={y}
              r={radius}
              strokeWidth={selected ? 4 : 2}
              className={clsx(city.hotspot ? "fill-alert" : "fill-green-ink", selected ? "stroke-ink" : "stroke-surface", "group-focus-visible:stroke-ink")}
            />
            {city.recent_count > 0 && (
              <text x={x} y={y} textAnchor="middle" dominantBaseline="central" className="pointer-events-none fill-white text-[11px] font-semibold">
                {city.recent_count}
              </text>
            )}
            <g direction="rtl">
              <text x={labelX} y={labelY - 3} textAnchor="end" className={clsx("text-[15px]", city.hotspot ? "fill-alert font-semibold" : "fill-ink", selected && "underline")}>
                <title>{city.name_he}</title>
                {fit(city.name_he, maxChars)}
              </text>
            </g>
            <text x={labelX} y={labelY + 12} textAnchor="start" className="fill-ink-3 font-mono text-[10px]">
              {city.city_code}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

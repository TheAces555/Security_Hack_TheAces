import clsx from 'clsx';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import type { City, Incident, Report, ServiceNode } from '@ccc/shared';
import { useCityStore } from '../../../app/store';
import { CARD, SEVERITY_META } from '../constants';
import { SEVERITY_HEX, StatusMap, placeIncident, type MapSeverity } from '../StatusMap';
import { MapLocationDialog } from './MapLocationDialog';

const SEVERITY_ORDER: MapSeverity[] = ['critical', 'high', 'medium', 'low', 'unknown'];

/**
 * "מפת העיר": open incidents on the map, filtered by severity.
 * The filter lives in the address (?sev=critical,high) so a filtered map can be shared.
 */
export function MapView({ city, nodes, incidents, reports }: { city: City; nodes: ServiceNode[]; incidents: Incident[]; reports: Report[] }) {
  const [params, setParams] = useSearchParams();
  const [pickedId, setPickedId] = useState<string | null>(null);
  const risks = useCityStore((state) => state.riskByIncident);

  const selected = useMemo(() => {
    const raw = params.get('sev');
    const list = raw ? (raw.split(',').filter((s) => SEVERITY_ORDER.includes(s as MapSeverity)) as MapSeverity[]) : SEVERITY_ORDER;
    return new Set(list);
  }, [params]);

  const update = (patch: Record<string, string | null>) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        for (const [k, v] of Object.entries(patch)) v === null ? next.delete(k) : next.set(k, v);
        return next;
      },
      { replace: true },
    );

  const toggle = (s: MapSeverity) => {
    const next = new Set(selected);
    if (next.has(s)) next.delete(s);
    else next.add(s);
    // All or none selected both mean "everything": keep the address clean.
    update({ sev: next.size === 0 || next.size === SEVERITY_ORDER.length ? null : SEVERITY_ORDER.filter((x) => next.has(x)).join(',') });
  };

  const counts = useMemo(() => {
    const c: Record<MapSeverity, number> = { critical: 0, high: 0, medium: 0, low: 0, unknown: 0 };
    for (const i of incidents) c[risks.get(i.id)?.band ?? 'unknown']++;
    return c;
  }, [incidents, risks]);

  const nodeByKey = useMemo(() => new Map(nodes.map((n) => [n.key, n])), [nodes]);
  const visible = useMemo(() => incidents.filter((i) => selected.has(risks.get(i.id)?.band ?? 'unknown')), [incidents, selected, risks]);
  const placed = useMemo(() => visible.map((i) => placeIncident(i, reports, nodeByKey, risks.get(i.id))).filter((p) => p !== null), [visible, reports, nodeByKey, risks]);
  const picked = placed.find((item) => item.incident.id === pickedId);
  const unplaced = visible.length - placed.length;

  const allSelected = selected.size === SEVERITY_ORDER.length;
  const fitKey = SEVERITY_ORDER.filter((s) => selected.has(s)).join(',') + `|${placed.length}`;

  // isolate: Leaflet's panes use z-index 400–1000; keep them inside this card so the add-event window stays on top.
  return (
    <section aria-label="מפת העיר" className={`isolate flex flex-col overflow-hidden shadow-card ${CARD}`}>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-line px-4 py-3">
        <div role="group" aria-label="סינון לפי חומרה" className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-pressed={allSelected}
            onClick={() => update({ sev: null })}
            className={clsx(
              'h-8 rounded-full border px-3 text-xs font-medium transition-colors',
              allSelected ? 'border-forest bg-forest text-white' : 'border-line bg-white text-muted hover:text-ink',
            )}
          >
            הכל <bdi className="tabular-nums opacity-80">{incidents.length}</bdi>
          </button>
          {SEVERITY_ORDER.map((s) => {
            const on = selected.has(s) && !allSelected;
            return (
              <button
                key={s}
                type="button"
                aria-pressed={selected.has(s)}
                onClick={() => (allSelected ? update({ sev: s }) : toggle(s))}
                disabled={counts[s] === 0 && !selected.has(s)}
                className={clsx(
                  'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors disabled:opacity-40',
                  on ? 'border-transparent text-ink' : 'border-line bg-white text-muted hover:text-ink',
                )}
                style={on ? { backgroundColor: `${SEVERITY_HEX[s]}26`, borderColor: `${SEVERITY_HEX[s]}66` } : undefined}
              >
                <span aria-hidden className="size-2.5 rounded-full" style={{ backgroundColor: SEVERITY_HEX[s] }} />
                {SEVERITY_META[s].label}
                <bdi className="tabular-nums opacity-70">{counts[s]}</bdi>
              </button>
            );
          })}
        </div>

      </div>

      {/* Leaflet stays LTR inside the RTL page. */}
      <div dir="ltr" className="relative h-[calc(100dvh-19rem)] min-h-[24rem]">
        <StatusMap city={city} placed={placed} fitKey={fitKey} onSelect={(item) => setPickedId(item.incident.id)} />
        <div dir="rtl" className="pointer-events-none absolute bottom-3 end-3 z-[1000] rounded-xl border border-line bg-white/95 px-3 py-2 text-[11px] text-muted shadow-card">
          <p aria-live="polite" className="font-medium text-ink">
            מוצגים <bdi>{placed.length}</bdi> מתוך <bdi>{incidents.length}</bdi> אירועים פתוחים
          </p>
          {unplaced > 0 && (
            <p>
              <bdi>{unplaced}</bdi> אירועים ללא מיקום ידוע ואינם על המפה
            </p>
          )}
          <p className="mt-1">לחיצה על אירוע מציגה את מיקומו ב-Google Maps</p>
          <p className="mt-1 flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <span aria-hidden className="inline-block size-3 rounded-full border-2 border-ink/60" /> מיקום מדווח
            </span>
            <span className="inline-flex items-center gap-1">
              <span aria-hidden className="inline-block size-3 rounded-full border-2 border-dashed border-ink/60" /> לפי השירות שנפגע
            </span>
          </p>
        </div>
      </div>
      {picked && <MapLocationDialog placed={picked} onClose={() => setPickedId(null)} />}
    </section>
  );
}

import clsx from 'clsx';
import { ExternalLink, MapPin, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { INCIDENT_STATUS_HE } from '@ccc/shared';
import { incidentPath } from '../../../app/nav';
import { useCityStore } from '../../../app/store';
import { SEVERITY_HEX, type PlacedIncident } from '../StatusMap';

const SEVERITY_HE = { critical: 'קריטי', high: 'גבוה', medium: 'בינוני', low: 'נמוך' } as const;

/**
 * Opened from a ring on the city map: where the incident is, on an embedded Google Map,
 * with a button to open the same point in Google Maps.
 */
export function MapLocationDialog({ placed, onClose }: { placed: PlacedIncident; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [leaving, setLeaving] = useState(false);
  const reports = useCityStore((s) => s.reports);
  const { incident, severity, at, reported } = placed;
  const [lat, lng] = at.map((n) => Number(n.toFixed(6))) as [number, number];

  const area = useMemo(() => reports.find((r) => r.incident_id === incident.id && !r.is_duplicate && r.area_name)?.area_name ?? null, [reports, incident.id]);

  const embed = `https://www.google.com/maps?q=${lat},${lng}&z=16&hl=iw&output=embed`;
  const external = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;

  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
  }, []);

  // Play the exit first, then unmount; the timer covers a missed transitionend.
  const close = () => setLeaving(true);
  useEffect(() => {
    if (!leaving) return;
    const t = window.setTimeout(onClose, 200);
    return () => window.clearTimeout(t);
  }, [leaving, onClose]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="loc-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => e.target === e.currentTarget && close()}
      onTransitionEnd={(e) => leaving && e.target === e.currentTarget && e.propertyName === 'opacity' && onClose()}
      data-leaving={leaving || undefined}
      className="st-quick m-auto w-[min(44rem,calc(100vw-1.5rem))] max-h-[calc(100dvh-2rem)] overflow-hidden rounded-2xl border border-line bg-white p-0 text-ink shadow-card backdrop:bg-forest/40"
    >
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
        <header className="flex items-start gap-3 px-5 pt-5 pb-4">
          <span aria-hidden className="mt-1 size-3 shrink-0 rounded-full" style={{ backgroundColor: SEVERITY_HEX[severity] }} />
          <div className="min-w-0 flex-1">
            <h2 id="loc-title" className="text-lg font-semibold leading-snug [overflow-wrap:anywhere]">
              {incident.title_he}
            </h2>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
              <span className="font-medium" style={{ color: SEVERITY_HEX[severity] }}>
                {SEVERITY_HE[severity]}
              </span>
              <span>{INCIDENT_STATUS_HE[incident.status]}</span>
              <span className="inline-flex items-center gap-1">
                <MapPin aria-hidden className="size-3.5" />
                {area ?? (reported ? 'מיקום מדווח' : 'מיקום משוער')}
              </span>
            </p>
          </div>
          <button type="button" onClick={close} aria-label="סגירת החלון" className="grid size-9 shrink-0 place-items-center rounded-full text-muted hover:bg-paper hover:text-ink">
            <X aria-hidden className="size-5" />
          </button>
        </header>

        <div className="px-5">
          <div className="relative aspect-[4/3] overflow-hidden rounded-xl border border-line bg-paper sm:aspect-[16/9]">
            <iframe
              title={`מיקום האירוע ${incident.title_he} ב-Google Maps`}
              src={embed}
              referrerPolicy="no-referrer"
              className="absolute inset-0 size-full border-0"
            />
          </div>
          {!reported && <p className="mt-2 text-xs text-muted">אף מדווח לא סימן מיקום. הנקודה היא מיקום השירות שנפגע, ולכן משוערת.</p>}
        </div>

        <footer className="mt-4 flex flex-wrap items-center gap-2 border-t border-line px-5 py-3">
          <a
            href={external}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-forest px-4 text-sm font-medium text-white hover:bg-forest/90"
          >
            <ExternalLink aria-hidden className="size-4" />
            פתיחה ב-Google Maps
          </a>
          <Link to={incidentPath(incident.id)} className="inline-flex h-10 items-center rounded-xl px-3 text-sm font-medium text-forest hover:bg-paper">
            לדף הטיפול באירוע
          </Link>
          <button type="button" onClick={close} className={clsx('ms-auto h-10 rounded-xl border border-line px-4 text-sm hover:bg-paper')}>
            סגירה
          </button>
        </footer>
      </div>
    </dialog>
  );
}

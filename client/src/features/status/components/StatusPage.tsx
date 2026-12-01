import { useCallback, useMemo, useRef, useState } from 'react';
import { TriangleExclamationPoint } from 'lucide-react';
import { useOpenIncident } from '../../../app/nav';
import { useCityStore } from '../../../app/store';
import { ApiError } from '../../../lib/api';
import { CARD, STATUS_META } from '../constants';
import '../status.css';
import { useFoldState } from '../hooks/useFoldState';
import { useNow } from '../hooks/useNow';
import { useStatusData, type NewEventValues } from '../hooks/useStatusData';
import { StatusMap } from '../StatusMap';
import type { CrisisEvent, EventStatus } from '../types';
import { AddEventModal } from './AddEventModal';
import { AiInsights } from './AiInsights';
import { EventsTable } from './EventsTable';
import { IncomingFeed } from './IncomingFeed';
import { StatCards } from './StatCards';
import { StatusHeader } from './StatusHeader';
import { SummaryCards } from './SummaryCards';
import { ToastProvider, useToast } from './Toasts';

const RELATIVE_TIME_REFRESH_MS = 30_000;

const errorDetail = (e: unknown) => (e instanceof ApiError ? e.message : 'נסו שוב בעוד רגע');

export function StatusPage() {
  return (
    <ToastProvider>
      <StatusScreen />
    </ToastProvider>
  );
}

function StatusScreen() {
  const data = useStatusData();
  const { incidents, serviceNodes } = useCityStore();
  const now = useNow(RELATIVE_TIME_REFRESH_MS);
  const toast = useToast();
  const openIncident = useOpenIncident();
  const [modalOpen, setModalOpen] = useState(false);
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const feedHeadingRef = useRef<HTMLHeadingElement>(null);
  const feedFold = useFoldState('feed');

  const handleStatusChange = useCallback(
    async (id: string, status: EventStatus) => {
      setPending((p) => new Set(p).add(id));
      try {
        await data.updateEventStatus(id, status);
        toast.show('סטטוס האירוע עודכן', { detail: STATUS_META[status].label });
      } catch (e) {
        toast.show('עדכון הסטטוס נכשל', { tone: 'error', detail: errorDetail(e) });
      } finally {
        setPending((p) => {
          const n = new Set(p);
          n.delete(id);
          return n;
        });
      }
    },
    [data, toast],
  );

  const handleCreate = useCallback(
    async (values: NewEventValues) => {
      try {
        await data.createEvent(values);
        setModalOpen(false);
        toast.show('הדיווח נקלט', { detail: 'האירוע יופיע בטבלה ברגע שיעובד' });
      } catch (e) {
        toast.show('יצירת האירוע נכשלה', { tone: 'error', detail: errorDetail(e) });
      }
    },
    [data, toast],
  );

  const unseen = useMemo(() => data.reports.filter((r) => !r.seen), [data.reports]);

  const handleNotifications = () => {
    feedFold.setFolded(false);
    feedHeadingRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    feedHeadingRef.current?.focus({ preventScroll: true });
    if (unseen.length) void data.markSeen(unseen.map((r) => r.id)).catch(() => undefined);
  };

  const openIncidents = useMemo(() => incidents.filter((i) => i.status !== 'RESOLVED'), [incidents]);

  return (
    <div dir="rtl" lang="he" className="status-root bg-paper text-ink">
      <div className="mx-auto flex max-w-[1600px] flex-col gap-4 px-4 py-5 sm:px-6 lg:px-8" aria-busy={data.loading}>
        <StatusHeader unreadCount={unseen.length} onNotifications={handleNotifications} onAddEvent={() => setModalOpen(true)} />

        {data.error ? (
          <div role="alert" className="flex items-center gap-3 rounded-2xl border border-ember/40 bg-ember-soft p-4 text-ember-ink">
            <TriangleExclamationPoint aria-hidden className="size-4" />
            <p className="flex-1 text-sm font-medium">{data.error}</p>
          </div>
        ) : data.loading || !data.overview || !data.city ? (
          <LoadingState />
        ) : (
          <>
            <SummaryCards counts={data.summary} />
            {data.overview.aiInsights && <AiInsights insights={data.overview.aiInsights} now={now} />}
            <StatCards overview={data.overview} />

            <div className="grid items-start gap-4 min-[1380px]:grid-cols-[minmax(0,1fr)_minmax(320px,370px)]">
              <EventsTable
                events={data.events}
                now={now}
                pendingIds={pending}
                onStatusChange={handleStatusChange}
                onOpenDetails={(e: CrisisEvent) => openIncident(e.id)}
              />
              <IncomingFeed
                ref={feedHeadingRef}
                reports={data.reports}
                events={data.events}
                now={now}
                folded={feedFold.folded}
                onToggleFold={feedFold.toggle}
              />
            </div>

            <section aria-labelledby="map-title" className={`overflow-hidden ${CARD}`}>
              <h2 id="map-title" className="px-5 py-3 text-sm font-medium text-ink">
                מפת העיר
              </h2>
              {/* Leaflet stays LTR inside the RTL page. `isolate` keeps Leaflet's z-indexes (400–1000)
                  inside this box, so the add-event modal (z-50) stays above the map. */}
              <div dir="ltr" className="relative isolate z-0 h-[28rem] border-t border-line">
                <StatusMap city={data.city} nodes={serviceNodes} incidents={openIncidents} />
              </div>
            </section>
          </>
        )}
      </div>

      {modalOpen && (
        <AddEventModal serviceOptions={data.serviceOptions} onClose={() => setModalOpen(false)} onSubmit={handleCreate} />
      )}
    </div>
  );
}

function LoadingState() {
  return (
    <div className="space-y-4" role="status">
      <span className="sr-only">טוען את תמונת המצב…</span>
      <div aria-hidden className="h-24 animate-pulse rounded-2xl border border-line bg-white motion-reduce:animate-none" />
      <div aria-hidden className="h-80 animate-pulse rounded-2xl border border-line bg-white motion-reduce:animate-none" />
    </div>
  );
}

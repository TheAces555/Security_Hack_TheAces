import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { TriangleExclamationPoint } from 'lucide-react';
import { useOpenIncident } from '../../../app/nav';
import { useCityStore } from '../../../app/store';
import { ApiError } from '../../../lib/api';
import { STATUS_META } from '../constants';
import '../status.css';
import { useNow } from '../hooks/useNow';
import { useStatusData, type NewEventValues } from '../hooks/useStatusData';
import type { CrisisEvent, EventStatus } from '../types';
import { AddEventModal } from './AddEventModal';
import { EventQuickView } from './EventQuickView';
import { EventsTable } from './EventsTable';
import { ResolveDialog } from './ResolveDialog';
import { MapView } from './MapView';
import { STATUS_VIEWS, StatusNav, VIEW_META, type StatusView } from './StatusNav';
import { OverviewView } from './StatusViews';
import { PrintReport } from './PrintReport';
import { ReportDialog, type ReportKind } from './ReportDialog';
import type { ReportRange } from '../utils/reportData';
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
  const { incidents, serviceNodes, reports, riskByIncident } = useCityStore();
  const now = useNow(RELATIVE_TIME_REFRESH_MS);
  const toast = useToast();
  const openIncident = useOpenIncident();
  const [modalOpen, setModalOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [printing, setPrinting] = useState<{ kind: ReportKind; range: ReportRange } | null>(null);
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const [closing, setClosing] = useState<CrisisEvent | null>(null);
  const [quickId, setQuickId] = useState<string | null>(null);

  const applyStatus = useCallback(
    async (id: string, status: EventStatus, note?: string) => {
      setPending((p) => new Set(p).add(id));
      try {
        await data.updateEventStatus(id, status, note);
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

  /** "טופל" needs a closing note first. */
  const handleStatusChange = useCallback(
    (id: string, status: EventStatus) => {
      if (status === 'resolved') setClosing(data.events.find((e) => e.id === id) ?? null);
      else void applyStatus(id, status);
    },
    [applyStatus, data.events],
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

  // The table holds only what still needs attention; resolved incidents stay in the counters.
  const activeEvents = useMemo(() => data.events.filter((e) => e.status !== 'resolved'), [data.events]);

  /** Event rows open a quick-view window; the full handling page opens from there. */
  const handleQuickView = useCallback(
    (e: CrisisEvent) => {
      if (e.hasUnseen) void data.markSeen(e.unseenReportIds).catch(() => undefined);
      setQuickId(e.id);
    },
    [data],
  );
  // Live data: the window follows the event, and closes once it is resolved or gone.
  const quickEvent = quickId ? activeEvents.find((e) => e.id === quickId) ?? null : null;

  const openIncidents = useMemo(() => incidents.filter((i) => i.status !== 'RESOLVED'), [incidents]);

  const [params] = useSearchParams();
  const requested = params.get('view') as StatusView | null;
  const view: StatusView = requested && STATUS_VIEWS.includes(requested) ? requested : 'overview';
  const meta = VIEW_META[view];
  const ready = !data.error && !data.loading && data.overview && data.city;

  return (
    <div dir="rtl" lang="he" className="status-root min-h-full bg-paper text-ink">
      <div className="mx-auto flex max-w-[1500px] flex-col gap-5 px-4 py-5 sm:px-6 lg:flex-row lg:gap-8 lg:px-8 lg:py-6" aria-busy={data.loading}>
        <StatusNav
          view={view}
          counts={{ events: activeEvents.length, critical: data.summary.critical }}
          onAddEvent={() => setModalOpen(true)}
          onReport={() => setReportOpen(true)}
        />

        <section className="flex min-w-0 flex-1 flex-col gap-4" aria-labelledby="status-view-title">
          <header>
            <h1 id="status-view-title" className="text-2xl font-semibold tracking-tight text-ink">
              {meta.label}
            </h1>
          </header>

          {data.error ? (
            <div role="alert" className="flex items-center gap-3 rounded-2xl border border-ember/40 bg-ember-soft p-4 text-ember-ink">
              <TriangleExclamationPoint aria-hidden className="size-4" />
              <p className="flex-1 text-sm font-medium">{data.error}</p>
            </div>
          ) : !ready ? (
            <LoadingState />
          ) : view === 'events' ? (
            <EventsTable events={activeEvents} now={now} onOpen={handleQuickView} />
          ) : view === 'map' ? (
            <MapView city={data.city!} nodes={serviceNodes} incidents={openIncidents} reports={reports} />
          ) : (
            <OverviewView counts={data.summary} overview={data.overview!} events={activeEvents} now={now} onOpen={handleQuickView} />
          )}
        </section>
      </div>

      {quickEvent && (
        <EventQuickView
          event={quickEvent}
          now={now}
          pending={pending.has(quickEvent.id)}
          onStatusChange={handleStatusChange}
          onOpenFull={() => openIncident(quickEvent.id)}
          onClose={() => setQuickId(null)}
        />
      )}

      {closing && (
        <ResolveDialog
          event={closing}
          onCancel={() => setClosing(null)}
          onConfirm={(note) => {
            void applyStatus(closing.id, 'resolved', note);
            setClosing(null);
          }}
        />
      )}

      {modalOpen && (
        <AddEventModal
          serviceOptions={data.serviceOptions}
          cityCenter={data.city ? { lat: data.city.center_lat, lng: data.city.center_lng, zoom: data.city.default_zoom } : null}
          onClose={() => setModalOpen(false)} onSubmit={handleCreate} />
      )}

      {reportOpen && (
        <ReportDialog
          onClose={() => setReportOpen(false)}
          onCreate={(kind, range) => {
            setReportOpen(false);
            setPrinting({ kind, range });
          }}
        />
      )}
      {printing && data.city && (
        <PrintReport
          kind={printing.kind}
          range={printing.range}
          city={data.city}
          incidents={incidents}
          reports={reports}
          serviceNodes={serviceNodes}
          risks={riskByIncident}
          onDone={() => setPrinting(null)}
        />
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

import { useCallback, useMemo, useRef, useState } from 'react';
import { RefreshCw, TriangleExclamationPoint } from 'lucide-react';
import { useCurrentUnit } from '../auth/useCurrentUnit';
import { STATUS_META } from '../constants';
import { useFoldState } from '../hooks/useFoldState';
import { useNow } from '../hooks/useNow';
import { useStatusData } from '../hooks/useStatusData';
import { DEPARTMENTS, getDepartment } from '../mock/presets';
import type { CrisisEvent, EventStatus, IncomingReport } from '../types';
import { AddEventModal, type EventFormValues, type ModalRequest } from './AddEventModal';
import { AiInsights } from './AiInsights';
import { EventsTable } from './EventsTable';
import { IncomingFeed } from './IncomingFeed';
import { StatCards } from './StatCards';
import { StatusHeader } from './StatusHeader';
import { StatusSidebar } from './StatusSidebar';
import { SummaryCards } from './SummaryCards';
import { ToastProvider, useToast } from './Toasts';

const RELATIVE_TIME_REFRESH_MS = 30_000;

/** Guess a category for a report-based draft from the sending department. */
const CATEGORY_BY_DEPT: Record<string, string> = {
  // A best guess only; the operator confirms it in the modal. SOC/CERT reports cover many types, so none.
  [DEPARTMENTS.traffic.code]: 'השבתת מערכות IoT',
  [DEPARTMENTS.water.code]: 'חדירה למערכות שליטה',
  [DEPARTMENTS.electric.code]: 'חדירה למערכות שליטה',
  [DEPARTMENTS.municipal106.code]: 'דיסאינפורמציה / Deepfake',
  [DEPARTMENTS.it.code]: 'מניעת שירות (DoS)',
};

function draftFromReport(report: IncomingReport): Partial<EventFormValues> {
  const dept = getDepartment(report.sourceDeptCode);
  const firstSentence = report.text.split(/[.!?]/)[0]?.trim() || report.text;
  return {
    title: firstSentence.length > 60 ? `${firstSentence.slice(0, 57)}…` : firstSentence,
    category: CATEGORY_BY_DEPT[report.sourceDeptCode] ?? '',
    severity: report.severity,
    status: 'received',
    description: `${report.sourceLabel}: ${report.text}`,
    deptCode: dept?.code ?? null,
    // location is intentionally left empty: reports carry no location, the operator must fill it.
  };
}

export function StatusPage() {
  return (
    <ToastProvider>
      <StatusScreen />
    </ToastProvider>
  );
}

function StatusScreen() {
  const unit = useCurrentUnit();
  const data = useStatusData(unit.cityCode);
  const now = useNow(RELATIVE_TIME_REFRESH_MS);
  const toast = useToast();
  const [modal, setModal] = useState<ModalRequest | null>(null);
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const feedHeadingRef = useRef<HTMLHeadingElement>(null);
  const feedFold = useFoldState('feed');

  const withPending = useCallback(async (id: string, fn: () => Promise<unknown>) => {
    setPending((p) => new Set(p).add(id));
    try {
      await fn();
      return true;
    } catch {
      return false;
    } finally {
      setPending((p) => {
        const n = new Set(p);
        n.delete(id);
        return n;
      });
    }
  }, []);

  const handleStatusChange = useCallback(
    async (id: string, status: EventStatus) => {
      const ok = await withPending(id, () => data.updateEventStatus(id, status));
      if (ok) toast.show('סטטוס האירוע עודכן', { detail: `${id} ← ${STATUS_META[status].label}` });
      else toast.show('עדכון הסטטוס נכשל', { tone: 'error', detail: 'נסו שוב בעוד רגע' });
    },
    [data, toast, withPending],
  );

  const handleLink = useCallback(
    async (reportId: string, eventId: string) => {
      const ok = await withPending(reportId, () => data.linkReport(reportId, eventId));
      if (ok) toast.show('הדיווח קושר לאירוע', { detail: `מקושר לאירוע ${eventId}` });
      else toast.show('קישור הדיווח נכשל', { tone: 'error' });
    },
    [data, toast, withPending],
  );

  const handleCreate = useCallback(
    async (values: EventFormValues, sourceReport?: IncomingReport) => {
      try {
        const event = sourceReport
          ? (await data.createEventFromReport(sourceReport.id, values)).event
          : await data.createEvent(values);
        setModal(null);
        toast.show('האירוע נוצר והועבר לתיעדוף', { detail: `${event.id} · ${event.title}` });
      } catch {
        toast.show('יצירת האירוע נכשלה', { tone: 'error', detail: 'בדקו את השדות ונסו שוב' });
      }
    },
    [data, toast],
  );

  const handleOpenDetails = useCallback(
    (event: CrisisEvent) => {
      // TODO(integration): navigate to Team B's incident window (route from shared/contracts.md).
      toast.show('חלון הטיפול באירוע יתווסף בהמשך', { tone: 'info', detail: `${event.id} · ${event.title}` });
    },
    [toast],
  );

  const unlinkedCount = useMemo(() => data.reports.filter((r) => !r.linkedEventId).length, [data.reports]);

  return (
    <div dir="rtl" lang="he" className="status-root flex min-h-dvh bg-paper text-ink">
      <StatusSidebar
        unit={unit}
        opsRoomCount={data.overview?.opsRoomActiveCount ?? 0}
        uptimePercent={data.overview?.systemUptimePercent}
      />

      <main className="min-w-0 flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-7" aria-busy={data.loading}>
        <div className="mx-auto flex max-w-[1600px] flex-col gap-4">
          <StatusHeader
            cityName={unit.cityName}
            cityCode={unit.cityCode}
            unreadCount={unlinkedCount}
            onNotifications={() => {
              feedFold.setFolded(false);
              feedHeadingRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              feedHeadingRef.current?.focus({ preventScroll: true });
            }}
            onAddEvent={() => setModal({})}
          />

          {data.error ? (
            <div role="alert" className="flex items-center gap-3 rounded-2xl border border-ember/40 bg-ember-soft p-4 text-ember-ink">
              <TriangleExclamationPoint aria-hidden className="size-4" />
              <p className="flex-1 text-sm font-medium">{data.error}</p>
              <button
                type="button"
                onClick={data.reload}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ember-ink"
              >
                <RefreshCw aria-hidden className="size-4" />
                ניסיון חוזר
              </button>
            </div>
          ) : data.loading || !data.overview ? (
            <LoadingState />
          ) : (
            <>
              <SummaryCards counts={data.summary} />
              <AiInsights insights={data.overview.aiInsights} now={now} />
              <StatCards overview={data.overview} />

              <div className="grid items-start gap-4 min-[1380px]:grid-cols-[minmax(0,1fr)_minmax(320px,370px)]">
                <EventsTable
                  events={data.events}
                  now={now}
                  pendingIds={pending}
                  onStatusChange={handleStatusChange}
                  onOpenDetails={handleOpenDetails}
                />
                <IncomingFeed
                  ref={feedHeadingRef}
                  reports={data.reports}
                  events={data.events}
                  now={now}
                  pendingIds={pending}
                  onLink={handleLink}
                  folded={feedFold.folded}
                  onToggleFold={feedFold.toggle}
                  onCreateFromReport={(report) => setModal({ sourceReport: report, initial: draftFromReport(report) })}
                />
              </div>
            </>
          )}
        </div>
      </main>

      {modal && <AddEventModal request={modal} onClose={() => setModal(null)} onSubmit={handleCreate} />}
    </div>
  );
}

function LoadingState() {
  return (
    <div className="space-y-4" role="status">
      <span className="sr-only">טוען את תמונת המצב…</span>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} aria-hidden className="h-28 animate-pulse rounded-2xl border border-line bg-white motion-reduce:animate-none" />
        ))}
      </div>
      <div aria-hidden className="h-24 animate-pulse rounded-2xl border border-line bg-white motion-reduce:animate-none" />
      <div aria-hidden className="h-80 animate-pulse rounded-2xl border border-line bg-white motion-reduce:animate-none" />
    </div>
  );
}

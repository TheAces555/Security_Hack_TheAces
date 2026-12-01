import { useCallback, useEffect, useMemo, useState } from 'react';
import { statusRepository, type EventDraft } from '../data';
import { computeSummary } from '../utils/summary';
import type { CrisisEvent, EventStatus, IncomingReport, NewEventInput, StatusOverview } from '../types';

interface State {
  cityCode: string;
  events: CrisisEvent[];
  reports: IncomingReport[];
  overview: StatusOverview | null;
  loading: boolean;
  error: string | null;
}

const initial = (cityCode: string): State => ({
  cityCode,
  events: [],
  reports: [],
  overview: null,
  loading: true,
  error: null,
});

function upsert<T extends { id: string }>(list: T[], item: T, prepend = true): T[] {
  const i = list.findIndex((x) => x.id === item.id);
  if (i === -1) return prepend ? [item, ...list] : [...list, item];
  const next = list.slice();
  next[i] = item;
  return next;
}

const byReceivedDesc = (a: IncomingReport, b: IncomingReport) => b.receivedAt.localeCompare(a.receivedAt);

/** The only way the UI talks to the status data layer. Everything is scoped to `cityCode`. */
export function useStatusData(cityCode: string) {
  const [state, setState] = useState<State>(() => initial(cityCode));
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState(initial(cityCode));

    Promise.all([
      statusRepository.listEvents(cityCode),
      statusRepository.listReports(cityCode),
      statusRepository.getOverview(cityCode),
    ])
      .then(([events, reports, overview]) => {
        if (cancelled) return;
        setState((s) => ({
          ...s,
          // Defense in depth: never render another city's rows even if a backend misbehaves.
          events: events.filter((e) => e.cityCode === cityCode),
          reports: reports.filter((r) => r.cityCode === cityCode).sort(byReceivedDesc),
          overview,
          loading: false,
        }));
      })
      .catch(() => {
        if (!cancelled) setState((s) => ({ ...s, loading: false, error: 'טעינת הנתונים נכשלה' }));
      });

    const unsubscribe = statusRepository.subscribe(cityCode, (change) => {
      if (cancelled) return;
      setState((s) => {
        if (change.type === 'event_upserted') {
          if (change.event.cityCode !== cityCode) return s;
          return { ...s, events: upsert(s.events, change.event) };
        }
        if (change.report.cityCode !== cityCode) return s;
        return { ...s, reports: upsert(s.reports, change.report).sort(byReceivedDesc) };
      });
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [cityCode, reloadKey]);

  // Mutations: the repository also pushes these through `subscribe`; upsert keeps it idempotent.
  const applyEvent = useCallback((event: CrisisEvent) => {
    setState((s) => (event.cityCode === s.cityCode ? { ...s, events: upsert(s.events, event) } : s));
  }, []);
  const applyReport = useCallback((report: IncomingReport) => {
    setState((s) =>
      report.cityCode === s.cityCode ? { ...s, reports: upsert(s.reports, report).sort(byReceivedDesc) } : s,
    );
  }, []);

  const updateEventStatus = useCallback(
    async (id: string, status: EventStatus) => {
      const event = await statusRepository.updateEventStatus(id, status);
      applyEvent(event);
      return event;
    },
    [applyEvent],
  );

  const createEvent = useCallback(
    async (input: Omit<NewEventInput, 'cityCode'>) => {
      const event = await statusRepository.createEvent({ ...input, cityCode });
      applyEvent(event);
      return event;
    },
    [applyEvent, cityCode],
  );

  const linkReport = useCallback(
    async (reportId: string, eventId: string) => {
      const res = await statusRepository.linkReport(reportId, eventId);
      applyReport(res.report);
      applyEvent(res.event);
      return res;
    },
    [applyEvent, applyReport],
  );

  const createEventFromReport = useCallback(
    async (reportId: string, draft?: EventDraft) => {
      const res = await statusRepository.createEventFromReport(reportId, draft);
      applyReport(res.report);
      applyEvent(res.event);
      return res;
    },
    [applyEvent, applyReport],
  );

  const summary = useMemo(() => computeSummary(state.events, state.overview), [state.events, state.overview]);

  return {
    events: state.events,
    reports: state.reports,
    overview: state.overview,
    summary,
    loading: state.loading,
    error: state.error,
    reload: () => setReloadKey((k) => k + 1),
    updateEventStatus,
    createEvent,
    linkReport,
    createEventFromReport,
  };
}

export type StatusData = ReturnType<typeof useStatusData>;

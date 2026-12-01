import { useCallback, useMemo } from 'react';
import type { Report } from '@ccc/shared';
import { useCityStore } from '../../../app/store';
import { api } from '../../../lib/api';
import { incidentsWithOpenContradiction, REPORTED_SEVERITY, STATUS_TO_DB, teamsByIncident, toEvent, toOverview } from '../data/live';
import { averageResponseTime, computeSummary, startOfDay } from '../utils/summary';
import { useNow } from './useNow';
import type { EventStatus, NewEventInput } from '../types';
import { parseLocalDateTime } from '../utils/validation';
import { expectOwnChange } from '../notifications/ownChanges';

export type NewEventValues = Omit<NewEventInput, 'cityCode'>;

/**
 * The status screen's data. Reads the shared city store, which the app shell fills for the
 * logged-in user's city only (RLS on every table). Writes go to the server, which derives the city
 * from the JWT; the result comes back over Realtime, so there is no local optimistic state.
 */
export function useStatusData() {
  const { city, status, error, incidents, reports, serviceNodes, resources, tasks, briefings, contradictions } = useCityStore();

  // Changes only at midnight, so "today" counters reset without re-deriving every minute.
  const dayStart = startOfDay(new Date(useNow(60_000)));
  const today = useMemo(() => new Date(dayStart), [dayStart]);

  const view = useMemo(() => {
    if (!city) return null;
    const byIncident = new Map<string, Report[]>();
    for (const r of [...reports].sort((a, b) => b.created_at.localeCompare(a.created_at))) {
      if (!r.incident_id) continue;
      const list = byIncident.get(r.incident_id) ?? [];
      list.push(r);
      byIncident.set(r.incident_id, list);
    }
    const nodeName = new Map(serviceNodes.map((n) => [n.key, n.name_he]));
    const teams = teamsByIncident(tasks, resources);
    const contradicted = incidentsWithOpenContradiction(contradictions);
    const events = incidents
      .map((i) => toEvent(i, city, byIncident, nodeName, teams, contradicted))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const overview = toOverview(city, incidents, serviceNodes, briefings, averageResponseTime(events, today));
    return { events, overview, summary: computeSummary(events, today) };
  }, [city, incidents, reports, serviceNodes, resources, tasks, briefings, contradictions, today]);

  const updateEventStatus = useCallback(async (id: string, next: EventStatus, note?: string) => {
    expectOwnChange(id);
    await api.post(`/incidents/${encodeURIComponent(id)}/status`, { status: STATUS_TO_DB[next], note });
  }, []);

  /** A manual event is a manual report; the analysis pipeline opens (or joins) the incident. */
  const createEvent = useCallback(async (v: NewEventValues) => {
    const occurredAt = parseLocalDateTime(v.occurredAt);
    if (!occurredAt) throw new Error('מועד התקיפה לא תקין');
    return api.post<{ reportId: string }>('/reports/manual', {
      occurredAt: occurredAt.toISOString(),
      domain: 'CYBER',
      titleHe: v.title.trim(),
      descriptionHe: v.description?.trim() || undefined,
      areaName: v.location.trim(),
      affectedAssetKeys: v.affectedServices ?? [],
      reportedSeverity: REPORTED_SEVERITY[v.severity],
      claims: { attack_type: v.category },
    });
  }, []);

  const markSeen = useCallback(async (reportIds: string[]) => {
    await Promise.all(reportIds.map((id) => api.post(`/reports/${encodeURIComponent(id)}/seen`, {})));
  }, []);

  return {
    city,
    serviceOptions: serviceNodes.map((n) => ({ key: n.key, name: n.name_he })),
    events: view?.events ?? [],
    overview: view?.overview ?? null,
    summary: view?.summary ?? computeSummary([]),
    loading: status === 'idle' || status === 'loading',
    /** Only blocking errors (no data yet). Live-connection drops are shown by the app shell. */
    error: !city && status === 'error' ? error : null,
    updateEventStatus,
    createEvent,
    markSeen,
  };
}

export type StatusData = ReturnType<typeof useStatusData>;

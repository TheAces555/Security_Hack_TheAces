// In-memory mock of StatusRepository. Simulates latency and a live feed.
import { LIVE_REPORT_POOL, seedEvents, seedReports } from '../mock/events';
import { seedOverviews } from '../mock/overview';
import { getDepartment, isValidCode } from '../mock/presets';
import { validateNewEvent } from '../utils/validation';
import {
  StatusRepositoryError,
  type EventDraft,
  type StatusRepository,
} from './statusRepository';
import type { CrisisEvent, IncomingReport, NewEventInput, StatusChange } from '../types';

const LIVE_REPORT_INTERVAL_MS = 25_000;

const wait = (min = 120, max = 320) =>
  new Promise<void>((resolve) => setTimeout(resolve, min + Math.random() * (max - min)));

const clone = <T,>(value: T): T => structuredClone(value);

function nextId(prefix: string, ids: string[]): string {
  const max = ids.reduce((acc, id) => {
    const n = Number(id.slice(prefix.length + 1));
    return Number.isFinite(n) && n > acc ? n : acc;
  }, 0);
  return `${prefix}-${max + 1}`;
}

function assertCode(code: string, what: string) {
  if (!isValidCode(code)) throw new StatusRepositoryError(`${what} must be a 6-digit code`);
}

export function createMockStatusRepository(): StatusRepository {
  const events: CrisisEvent[] = seedEvents();
  const reports: IncomingReport[] = seedReports();
  const overviews = seedOverviews();
  const listeners = new Set<{ cityCode: string; onChange: (c: StatusChange) => void }>();
  const poolCursor: Record<string, number> = {};

  const emit = (cityCode: string, change: StatusChange) => {
    for (const l of listeners) if (l.cityCode === cityCode) l.onChange(clone(change));
  };

  const findEvent = (id: string) => {
    const e = events.find((x) => x.id === id);
    if (!e) throw new StatusRepositoryError(`Event ${id} not found`);
    return e;
  };
  const findReport = (id: string) => {
    const r = reports.find((x) => x.id === id);
    if (!r) throw new StatusRepositoryError(`Report ${id} not found`);
    return r;
  };

  const insertEvent = (input: NewEventInput): CrisisEvent => {
    assertCode(input.cityCode, 'cityCode');
    if (input.deptCode !== null) assertCode(input.deptCode, 'deptCode');
    const errors = validateNewEvent(input);
    if (Object.keys(errors).length > 0) throw new StatusRepositoryError('Invalid event input');
    const event: CrisisEvent = {
      id: nextId('INC', events.map((e) => e.id)),
      cityCode: input.cityCode,
      title: input.title.trim(),
      category: input.category,
      severity: input.severity,
      status: input.status,
      deptCode: input.deptCode,
      teamName: input.teamName?.trim() || undefined,
      location: input.location.trim(),
      affectedServices: input.affectedServices?.map((x) => x.trim()).filter(Boolean),
      description: input.description?.trim() || undefined,
      updatedAt: new Date().toISOString(),
      linkedReportIds: [],
    };
    events.unshift(event);
    return event;
  };

  const doLink = (report: IncomingReport, event: CrisisEvent) => {
    if (report.cityCode !== event.cityCode) {
      throw new StatusRepositoryError('Report and event belong to different cities');
    }
    if (report.linkedEventId && report.linkedEventId !== event.id) {
      const prev = events.find((e) => e.id === report.linkedEventId);
      if (prev) prev.linkedReportIds = prev.linkedReportIds.filter((id) => id !== report.id);
    }
    report.linkedEventId = event.id;
    if (!event.linkedReportIds.includes(report.id)) event.linkedReportIds.push(report.id);
    event.updatedAt = new Date().toISOString();
    emit(report.cityCode, { type: 'report_upserted', report });
    emit(event.cityCode, { type: 'event_upserted', event });
  };

  const tick = (cityCode: string) => {
    const pool = LIVE_REPORT_POOL[cityCode];
    if (pool && pool.length > 0) {
      const i = poolCursor[cityCode] ?? 0;
      poolCursor[cityCode] = (i + 1) % pool.length;
      const template = pool[i]!;
      const report: IncomingReport = {
        ...template,
        id: nextId('RPT', reports.map((r) => r.id)),
        cityCode,
        receivedAt: new Date().toISOString(),
      };
      reports.unshift(report);
      emit(cityCode, { type: 'report_upserted', report });
    }
    // Occasionally an event gets a field update.
    if (Math.random() < 0.5) {
      const candidates = events.filter((e) => e.cityCode === cityCode && e.status !== 'resolved');
      const target = candidates[Math.floor(Math.random() * candidates.length)];
      if (target) {
        target.updatedAt = new Date().toISOString();
        emit(cityCode, { type: 'event_upserted', event: target });
      }
    }
  };

  return {
    async listEvents(cityCode) {
      assertCode(cityCode, 'cityCode');
      await wait();
      return clone(events.filter((e) => e.cityCode === cityCode));
    },

    async listReports(cityCode) {
      assertCode(cityCode, 'cityCode');
      await wait();
      return clone(reports.filter((r) => r.cityCode === cityCode));
    },

    async getOverview(cityCode) {
      assertCode(cityCode, 'cityCode');
      await wait(60, 160);
      const o = overviews.find((x) => x.cityCode === cityCode);
      return o ? clone(o) : null;
    },

    async updateEventStatus(id, status) {
      await wait();
      const event = findEvent(id);
      event.status = status;
      event.updatedAt = new Date().toISOString();
      emit(event.cityCode, { type: 'event_upserted', event });
      return clone(event);
    },

    async createEvent(input) {
      await wait();
      const event = insertEvent(input);
      emit(event.cityCode, { type: 'event_upserted', event });
      return clone(event);
    },

    async linkReport(reportId, eventId) {
      await wait();
      const report = findReport(reportId);
      const event = findEvent(eventId);
      doLink(report, event);
      return { report: clone(report), event: clone(event) };
    },

    async createEventFromReport(reportId, draft: EventDraft = {}) {
      await wait();
      const report = findReport(reportId);
      const sourceDept = getDepartment(report.sourceDeptCode);
      const event = insertEvent({
        cityCode: report.cityCode,
        title: draft.title ?? report.text,
        category: draft.category ?? '',
        severity: draft.severity ?? report.severity,
        status: draft.status ?? 'received',
        location: draft.location ?? '',
        description: draft.description ?? `${report.sourceLabel}: ${report.text}`,
        deptCode: draft.deptCode !== undefined ? draft.deptCode : (sourceDept?.code ?? null),
        teamName: draft.teamName,
        affectedServices: draft.affectedServices,
      });
      doLink(report, event);
      return { report: clone(report), event: clone(event) };
    },

    subscribe(cityCode, onChange) {
      assertCode(cityCode, 'cityCode');
      const listener = { cityCode, onChange };
      listeners.add(listener);
      const timer = setInterval(() => tick(cityCode), LIVE_REPORT_INTERVAL_MS);
      return () => {
        listeners.delete(listener);
        clearInterval(timer);
      };
    },
  };
}

export const mockStatusRepository = createMockStatusRepository();

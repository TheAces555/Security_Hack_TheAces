import type {
  CrisisEvent,
  EventStatus,
  IncomingReport,
  NewEventInput,
  StatusChange,
  StatusOverview,
} from '../types';

export type EventDraft = Partial<Omit<NewEventInput, 'cityCode'>>;

/**
 * Data access for the status screen. UI never calls this directly. It goes through useStatusData().
 *
 * TODO(integration): add a Supabase/API implementation (e.g. `supabaseStatusRepository`) that follows
 * shared/contracts.md once Foundation publishes it:
 *   - reads under RLS with @supabase/supabase-js, filtered by the user's city (the server resolves city_id from the JWT),
 *   - mutations through the server API (never trust a client-supplied city code for authorization),
 *   - `subscribe` backed by Supabase Realtime on the events / reports tables.
 * Then switch the export in ./index.ts.
 */
export interface StatusRepository {
  listEvents(cityCode: string): Promise<CrisisEvent[]>;
  listReports(cityCode: string): Promise<IncomingReport[]>;
  /** Stat cards, AI insights and summary offsets. Static mock today. */
  getOverview(cityCode: string): Promise<StatusOverview | null>;
  updateEventStatus(id: string, status: EventStatus): Promise<CrisisEvent>;
  createEvent(input: NewEventInput): Promise<CrisisEvent>;
  linkReport(reportId: string, eventId: string): Promise<{ report: IncomingReport; event: CrisisEvent }>;
  /** Creates an event from a report (optionally overriding fields from the modal) and links the report to it. */
  createEventFromReport(
    reportId: string,
    draft?: EventDraft,
  ): Promise<{ report: IncomingReport; event: CrisisEvent }>;
  /** Pushes every change for this city (including our own mutations). Returns an unsubscribe function. */
  subscribe(cityCode: string, onChange: (change: StatusChange) => void): () => void;
}

export class StatusRepositoryError extends Error {}

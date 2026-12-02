import { create } from "zustand";
import type { Briefing, City, CityRiskEvaluation, Contradiction, Incident, IncidentCriteriaResponse, IncidentRiskResult, RealtimeRowMap, RealtimeTable, Report, Resource, ServiceNode, Task, TimelineEntry } from "@ccc/shared";

/** Store key for each realtime table. */
export const TABLE_KEY = {
  reports: "reports",
  incidents: "incidents",
  tasks: "tasks",
  timeline: "timeline",
  service_nodes: "serviceNodes",
  contradictions: "contradictions",
  resources: "resources",
  briefings: "briefings",
} as const satisfies Record<RealtimeTable, string>;

export interface CityData {
  reports: Report[];
  incidents: Incident[];
  tasks: Task[];
  timeline: TimelineEntry[];
  serviceNodes: ServiceNode[];
  contradictions: Contradiction[];
  resources: Resource[];
  briefings: Briefing[];
}

interface CityStore extends CityData {
  city: City | null;
  /** idle: no city yet; loading: first fetch; live: subscribed; error: see `error`. */
  status: "idle" | "loading" | "live" | "error";
  error: string | null;
  /** Simulated city clock offset: cityNow = Date.now() + clockOffsetMs (speed handled by polling). */
  clockOffsetMs: number;
  clockSimulated: boolean;
  risk: CityRiskEvaluation | null;
  riskByIncident: ReadonlyMap<string, IncidentRiskResult>;
  criteriaByIncident: ReadonlyMap<string, IncidentCriteriaResponse>;
  riskError: string | null;
  riskRefresh: number;
  reset: () => void;
  setAll: (city: City, data: CityData) => void;
  upsertRow: <T extends RealtimeTable>(table: T, row: RealtimeRowMap[T]) => void;
  removeRow: (table: RealtimeTable, id: string) => void;
}

const empty: CityData = { reports: [], incidents: [], tasks: [], timeline: [], serviceNodes: [], contradictions: [], resources: [], briefings: [] };
export const emptyRisk: Pick<CityStore, "risk" | "riskByIncident" | "criteriaByIncident" | "riskError"> = {
  risk: null, riskByIncident: new Map(), criteriaByIncident: new Map(), riskError: null,
};

/**
 * The single source of city data for every screen. Filled by useCityRealtime(); teams only read.
 * Writes go through the server API, and the change arrives back here over Realtime.
 */
export const useCityStore = create<CityStore>()((set) => ({
  ...empty,
  ...emptyRisk,
  city: null,
  status: "idle",
  error: null,
  clockOffsetMs: 0,
  clockSimulated: false,
  riskRefresh: 0,
  reset: () => set({ ...empty, ...emptyRisk, city: null, status: "idle", error: null }),
  setAll: (city, data) => set({ city, ...data, status: "live", error: null }),
  upsertRow: (table, row) =>
    set((s) => {
      const key = TABLE_KEY[table];
      const list = s[key] as { id: string }[];
      const i = list.findIndex((r) => r.id === (row as { id: string }).id);
      const next = i === -1 ? [...list, row] : list.map((r, j) => (j === i ? row : r));
      return { [key]: next } as Partial<CityStore>;
    }),
  removeRow: (table, id) =>
    set((s) => {
      const key = TABLE_KEY[table];
      return { [key]: (s[key] as { id: string }[]).filter((r) => r.id !== id) } as Partial<CityStore>;
    }),
}));

/** Current city time, honouring the simulated clock. */
export const cityNow = () => new Date(Date.now() + useCityStore.getState().clockOffsetMs);

export const refreshCityRisk = () => useCityStore.setState((state) => ({ riskRefresh: state.riskRefresh + 1 }));

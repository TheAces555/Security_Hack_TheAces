import { Link, useParams, useSearchParams } from "react-router";
import { useCityStore } from "../../app/store.ts";
import { EmptyState, PageHeader } from "../../app/ui.tsx";
import { IncidentAdviceSummary } from "../assessment/IncidentAdviceSummary.tsx";
import { IncidentHandling } from "./IncidentHandling.tsx";
import { IncidentsTable } from "./IncidentsTable.tsx";
import { SyntheticIncidentHandling } from "./SyntheticIncidentHandling.tsx";

/**
 * "טיפול באירוע" (Team B).
 *   /incident      → window 1: all incidents in a compact, sortable table.
 *   /incident/:id  → window 2: handling one incident.
 */
export function IncidentPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const cityId = useCityStore((s) => s.city?.id);
  const incidents = useCityStore((s) => s.incidents);
  const status = useCityStore((s) => s.status);

  if (!id) return params.get("data") === "demo" ? <IncidentAdviceArchive key={cityId ?? "loading"} /> : <IncidentsTable />;
  if (params.get("data") === "demo" && /^E-R(?:[1-9]|1[0-6])$/.test(id)) return cityId
    ? <SyntheticIncidentHandling key={`${cityId}:${id}`} id={id} /> : <EmptyState>טוען אירוע הדגמה…</EmptyState>;

  // Only this city's incidents are in the store (RLS), so another city's id is simply "not found".
  const incident = incidents.find((i) => i.id === id);
  if (!incident) return <div className="p-3 sm:p-6"><EmptyState>{status === "live" ? "האירוע לא נמצא בעיר הזו" : "טוען…"}</EmptyState></div>;
  return <IncidentHandling key={incident.id} incident={incident} />;
}

function IncidentAdviceArchive() {
  return <div className="mx-auto flex max-w-6xl flex-col gap-5 p-3 sm:p-6">
    <PageHeader title="ארכיון המלצות AI"><Link to="/incident" className="text-sm text-green-ink underline">חזרה לאירועים</Link></PageHeader>
    <IncidentAdviceSummary />
  </div>;
}

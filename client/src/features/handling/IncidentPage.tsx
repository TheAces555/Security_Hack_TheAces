import { useParams } from "react-router";
import { useCityStore } from "../../app/store.ts";
import { EmptyState } from "../../app/ui.tsx";
import { IncidentHandling } from "./IncidentHandling.tsx";
import { IncidentsTable } from "./IncidentsTable.tsx";

/**
 * "טיפול באירוע" (Team B).
 *   /incident      → window 1: all incidents in a compact, sortable table.
 *   /incident/:id  → window 2: handling one incident.
 */
export function IncidentPage() {
  const { id } = useParams();
  const incidents = useCityStore((s) => s.incidents);
  const status = useCityStore((s) => s.status);

  if (!id) return <IncidentsTable />;

  // Only this city's incidents are in the store (RLS), so another city's id is simply "not found".
  const incident = incidents.find((i) => i.id === id);
  if (!incident) return <div className="p-3 sm:p-6"><EmptyState>{status === "live" ? "האירוע לא נמצא בעיר הזו" : "טוען…"}</EmptyState></div>;
  return <IncidentHandling key={incident.id} incident={incident} />;
}

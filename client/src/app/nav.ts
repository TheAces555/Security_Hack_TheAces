import { useNavigate } from "react-router";
import { router } from "./router.tsx";

/** Opens the incident handling screen (Team B). Usable from anywhere, including outside React. */
export function openIncident(id: string) {
  void router.navigate(`/incident/${id}`);
}

export function useOpenIncident() {
  const navigate = useNavigate();
  return (id: string) => navigate(`/incident/${id}`);
}

export const incidentPath = (id: string) => `/incident/${id}`;
export const syntheticIncidentPath = (id: string, tab?: "ai") => `${incidentPath(id)}?data=demo${tab ? `&tab=${tab}` : ""}`;

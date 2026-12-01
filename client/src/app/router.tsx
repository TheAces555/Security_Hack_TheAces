import { createBrowserRouter, Navigate } from "react-router";
import { HOME_ROUTE } from "@ccc/shared";
import { useAuth } from "./auth.ts";
import { AdminPage } from "../features/admin/AdminPage.tsx";
import { SituationPage } from "../features/admin/SituationPage.tsx";
import { AgencyPage } from "../features/agency-portal/AgencyPage.tsx";
import { AssessmentPage } from "../features/assessment/AssessmentPage.tsx";
import { IncidentPage } from "../features/handling/IncidentPage.tsx";
import { StatusPage } from "../features/status/StatusPage.tsx";
import { LoginPage } from "./LoginPage.tsx";
import { RequireAuth } from "./RequireAuth.tsx";
import { Shell } from "./Shell.tsx";

const CITY = ["city_commander", "city_operator"] as const;

/** Client routes (shared/contracts.md). Screens live in features/<team>/. */
export const router = createBrowserRouter([
  { path: "/login", element: <LoginPage /> },
  {
    element: (
      <RequireAuth>
        <Shell />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <HomeRedirect /> },
      { path: "/status", element: <RequireAuth roles={[...CITY]}><StatusPage /></RequireAuth> },
      { path: "/incident", element: <RequireAuth roles={[...CITY]}><IncidentPage /></RequireAuth> },
      { path: "/incident/:id", element: <RequireAuth roles={[...CITY]}><IncidentPage /></RequireAuth> },
      { path: "/assessment", element: <RequireAuth roles={[...CITY]}><AssessmentPage /></RequireAuth> },
      { path: "/agency", element: <RequireAuth roles={["agency_user"]}><AgencyPage /></RequireAuth> },
      { path: "/admin/situation", element: <RequireAuth roles={["admin"]}><SituationPage /></RequireAuth> },
      { path: "/admin", element: <RequireAuth roles={["admin"]}><AdminPage /></RequireAuth> },
    ],
  },
  { path: "*", element: <Navigate to="/" replace /> },
]);

function HomeRedirect() {
  const role = useAuth((s) => s.me?.profile.role);
  return <Navigate to={role ? HOME_ROUTE[role] : "/login"} replace />;
}

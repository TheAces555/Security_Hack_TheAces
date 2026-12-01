import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { HOME_ROUTE, type Role } from "@ccc/shared";
import { useAuth } from "./auth.ts";
import { Button } from "./ui.tsx";

/** Gate for signed-in routes. `roles` limits who may open it; others go to their own home screen. */
export function RequireAuth({ roles, children }: { roles?: Role[]; children: ReactNode }) {
  const { status, me, error, signOut } = useAuth();
  const location = useLocation();

  if (status === "loading") return <p className="p-8 text-sm text-ink-3">טוען…</p>;
  if (status === "error")
    return (
      <div className="mx-auto mt-24 max-w-md rounded-lg border border-line bg-surface p-6">
        <p className="text-sm text-status-down">{error}</p>
        <Button className="mt-4" onClick={() => void signOut()}>
          חזרה לכניסה
        </Button>
      </div>
    );
  if (status !== "signed-in" || !me) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (roles && !roles.includes(me.profile.role)) return <Navigate to={HOME_ROUTE[me.profile.role]} replace />;
  return <>{children}</>;
}

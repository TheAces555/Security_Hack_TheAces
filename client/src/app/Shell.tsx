import clsx from "clsx";
import { LogOut } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { NavLink, Outlet } from "react-router";
import { ROLE_HE } from "@ccc/shared";
import { CriticalAlertDialog } from "../features/status/notifications/CriticalAlertDialog.tsx";
import { LiveBanners } from "../features/status/notifications/LiveBanners.tsx";
import { Num, formatTime } from "../lib/format.tsx";
import { useAuth } from "./auth.ts";
import { useCityStore } from "./store.ts";
import { ToastContainer } from "./toast.tsx";
import { useCityRealtime } from "./useCityRealtime.ts";
import { useCityRisk } from "./useCityRisk.ts";

const CITY_NAV = [
  { to: "/status", label: "סטטוס אירועים" },
  { to: "/incident", label: "טיפול באירוע" },
  { to: "/assessment", label: "הערכת מצב" },
] as const;

function CityClock() {
  const simulated = useCityStore((s) => s.clockSimulated);
  const offset = useCityStore((s) => s.clockOffsetMs);
  const [tick, setTick] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <span className="text-sm text-ink-2" title={simulated ? "שעון מדומה של התרחיש" : "שעון אמת"}>
      <Num className="font-medium text-ink">{formatTime(new Date(tick + offset))}</Num>
      {simulated && <span className="ms-1.5 text-xs text-brown-ink">מדומה</span>}
    </span>
  );
}

/** Overall city state from the highest open risk, plus the live-connection state. */
function CityStatusPill() {
  const incidents = useCityStore((s) => s.incidents);
  const status = useCityStore((s) => s.status);
  const active = useMemo(() => incidents.filter((i) => i.status !== "RESOLVED"), [incidents]);
  const level = useCityStore((s) => s.risk?.active[0]?.band);
  const open = active.length;

  if (status === "loading" || status === "idle") return <span className="text-xs text-ink-3">טוען נתונים…</span>;
  if (status === "error")
    return (
      <span className="inline-flex items-center gap-2 rounded-full border border-status-down/30 px-3 py-1 text-xs text-status-down">
        <span aria-hidden className="size-1.5 rounded-full bg-status-down" />
        מנותק
      </span>
    );

  const label = open === 0 ? "שגרה" : level === "critical" ? "חירום" : level === "high" ? "כוננות גבוהה" : "אירועים פעילים";
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-2 whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium",
        open === 0 ? "bg-green-wash text-green-ink" : level === "critical" ? "bg-risk-critical text-white" : "bg-sunken text-ink",
      )}
      title="מחובר לעדכונים חיים"
    >
      <span aria-hidden className={clsx("size-1.5 rounded-full", open === 0 || level !== "critical" ? "bg-green-ink" : "bg-white")} />
      {label}
      {open > 0 && (
        <span className="font-normal opacity-80">
          <Num>{open}</Num> פתוחים
        </span>
      )}
    </span>
  );
}

export function Shell() {
  const me = useAuth((s) => s.me);
  const signOut = useAuth((s) => s.signOut);
  const city = me?.city ?? null;
  useCityRealtime(city);
  useCityRisk(city?.id);
  const isAgency = me?.profile.role === "agency_user";
  const isAdmin = me?.profile.role === "admin";
  const nav = isAdmin
    ? [
        { to: "/admin/situation", label: "מצב כללי" },
        { to: "/admin", label: "ניהול מערכת", end: true },
      ]
    : isAgency ? [{ to: "/agency", label: "מצב אירועים" }] : CITY_NAV;

  return (
    <div className="flex h-full flex-col">
      {/* Wide: one 56px row. Narrow: brand + user on the first row, the screen tabs on a scrollable second row. */}
      <header className="flex shrink-0 flex-wrap items-center gap-x-3 border-b border-line bg-surface px-3 sm:px-5 lg:h-14 lg:flex-nowrap lg:gap-x-6">
        <div className="flex h-14 min-w-0 items-center gap-2 lg:h-auto">
          {city ? (
            <>
              <span className="truncate text-base font-semibold text-ink">עיריית {city.name_he}</span>
              <Num className="hidden rounded-sm border border-brown/40 px-1.5 font-mono text-xs text-brown-ink sm:inline">{city.city_code}</Num>
            </>
          ) : (
            <>
              <span className="truncate text-base font-semibold text-ink">{isAdmin ? "מרכז שליטה עירוני" : (me?.agency?.name_he ?? "")}</span>
              {me?.agency && <Num className="rounded-sm border border-brown/40 px-1.5 font-mono text-xs text-brown-ink">{me.agency.agency_code}</Num>}
            </>
          )}
        </div>

        <nav aria-label="מסכים" className="order-last -mx-3 flex h-11 w-[calc(100%+1.5rem)] items-stretch gap-1 overflow-x-auto border-t border-line px-1.5 sm:-mx-5 sm:w-[calc(100%+2.5rem)] sm:px-3.5 lg:order-none lg:mx-0 lg:h-full lg:w-auto lg:border-t-0 lg:px-0">
          {nav.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={"end" in n}
              className={({ isActive }) =>
                clsx(
                  // Phones: the screens share the row evenly, so the menu never scrolls sideways.
                  "relative flex min-w-0 flex-1 items-center justify-center whitespace-nowrap px-1.5 text-sm transition-colors max-[359px]:text-xs sm:flex-none sm:shrink-0 sm:px-3",
                  isActive ? "font-medium text-ink after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-green" : "text-ink-2 hover:text-ink",
                )
              }
            >
              {n.label}
            </NavLink>
          ))}
        </nav>

        <div className="ms-auto flex h-14 shrink-0 items-center gap-3 sm:gap-5 lg:h-auto">
          {city && <CityStatusPill />}
          {city && (
            <span className="hidden sm:inline">
              <CityClock />
            </span>
          )}
          <div className="flex items-center gap-2 sm:border-s sm:border-line sm:ps-5">
            <div className="hidden text-end leading-tight md:block">
              <p className="text-sm text-ink">{me?.profile.full_name}</p>
              <p className="text-xs text-ink-3">{me ? ROLE_HE[me.profile.role] : ""}</p>
            </div>
            <button type="button" onClick={() => void signOut()} className="grid size-8 place-items-center rounded-md text-ink-2 hover:bg-sunken hover:text-ink" aria-label="התנתקות" title="התנתקות">
              <LogOut className="size-4 -scale-x-100" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      </header>

      <CityErrorBanner />
      <main className="min-h-0 flex-1 overflow-y-auto">
        <Outlet />
      </main>
      {city && <LiveBanners />}
      {city && <CriticalAlertDialog />}
      <ToastContainer />
    </div>
  );
}

function CityErrorBanner() {
  const error = useCityStore((s) => s.error ?? (s.riskError && `עדכון הערכת סיכון נכשל: ${s.riskError}`));
  if (!error) return null;
  return (
    <div role="alert" className="border-b border-status-down/20 bg-surface px-5 py-2 text-sm text-status-down">
      {error}
    </div>
  );
}

/**
 * Temporary banners for live updates from external agencies (Team A).
 * Mounted once by the app shell; listens to the city store and shows a card under the top bar
 * that goes away by itself after a few seconds (paused while hovered, focused or the tab is hidden).
 */
import clsx from "clsx";
import { RadioTower, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { incidentPath } from "../../../app/nav.ts";
import { useCityStore } from "../../../app/store.ts";
import { collapseBurst, collectChanges, resolvePending, type Banner, type BannerTone } from "./detect.ts";
import { isOwnChange } from "./ownChanges.ts";

/** Wait for the report↔incident link to arrive before deciding what a new row means. */
const SETTLE_MS = 1200;
/** null: stays until closed. Critical new incidents also get the blocking CriticalAlertDialog. */
const SHOW_MS: Record<BannerTone, number | null> = { critical: null, warning: null, info: 8000, good: 6000 };
const LEAVE_MS = 200;
const MAX_ON_SCREEN = 3;

const TONE: Record<BannerTone, { edge: string; dot: string }> = {
  critical: { edge: "border-s-risk-critical", dot: "bg-risk-critical" },
  warning: { edge: "border-s-risk-high", dot: "bg-risk-high" },
  info: { edge: "border-s-sky", dot: "bg-sky-ink" },
  good: { edge: "border-s-green", dot: "bg-green-ink" },
};

interface Shown extends Banner {
  leaving: boolean;
}

export function LiveBanners() {
  const [items, setItems] = useState<Shown[]>([]);
  const seen = useRef(new Set<string>());

  const dismiss = useCallback((id: string) => {
    setItems((list) => list.map((b) => (b.id === id ? { ...b, leaving: true } : b)));
    setTimeout(() => setItems((list) => list.filter((b) => b.id !== id)), LEAVE_MS);
  }, []);

  const push = useCallback((banners: Banner[]) => {
    const fresh = collapseBurst(banners.filter((b) => !seen.current.has(b.id)));
    if (!fresh.length) return;
    for (const b of fresh) seen.current.add(b.id);
    setItems((list) => [...list, ...fresh.map((b) => ({ ...b, leaving: false }))].slice(-MAX_ON_SCREEN));
  }, []);

  useEffect(() => {
    const newIncidents = new Set<string>();
    const newReports = new Set<string>();
    let timer: ReturnType<typeof setTimeout> | undefined;

    const unsubscribe = useCityStore.subscribe((next, prev) => {
      // Only row-by-row realtime changes: never the first load, a reload or a city switch.
      if (next.status !== "live" || prev.status !== "live" || next.city?.id !== prev.city?.id) return;
      if (next.incidents === prev.incidents && next.reports === prev.reports && next.contradictions === prev.contradictions
        && next.riskByIncident === prev.riskByIncident) return;

      const changes = collectChanges(prev, next, isOwnChange);
      if (changes.immediate.length) push(changes.immediate);
      changes.newIncidentIds.forEach((id) => newIncidents.add(id));
      changes.newExternalReportIds.forEach((id) => newReports.add(id));
      if (!newIncidents.size && !newReports.size) return;

      clearTimeout(timer);
      timer = setTimeout(() => {
        const state = useCityStore.getState();
        const banners = resolvePending(state, newIncidents, newReports);
        newIncidents.clear();
        newReports.clear();
        push(banners);
      }, SETTLE_MS);
    });
    return () => {
      unsubscribe();
      clearTimeout(timer);
    };
  }, [push]);

  return (
    <div
      aria-live="polite"
      aria-label="התראות על עדכונים חיים"
      className="pointer-events-none fixed inset-x-3 top-[7.25rem] z-[1500] flex flex-col items-stretch gap-2 sm:inset-x-auto sm:end-5 sm:w-96 lg:top-[4.25rem]"
    >
      {items.map((b) => (
        <BannerCard key={b.id} banner={b} onDismiss={dismiss} />
      ))}
    </div>
  );
}

function BannerCard({ banner, onDismiss }: { banner: Shown; onDismiss: (id: string) => void }) {
  const [hovered, setHovered] = useState(false);
  const [hidden, setHidden] = useState(() => document.hidden);

  useEffect(() => {
    const onVisibility = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  // The countdown restarts after a pause, so a banner is never lost while nobody is looking.
  useEffect(() => {
    const duration = SHOW_MS[banner.tone];
    if (duration === null || hovered || hidden || banner.leaving) return;
    const t = setTimeout(() => onDismiss(banner.id), duration);
    return () => clearTimeout(t);
  }, [hovered, hidden, banner.leaving, banner.id, banner.tone, onDismiss]);

  const tone = TONE[banner.tone];
  return (
    <div
      role={banner.tone === "critical" ? "alert" : "status"}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
      className={clsx(
        "toast-in pointer-events-auto flex items-start gap-3 rounded-md border border-s-4 border-line bg-surface py-3 ps-3 pe-2 shadow-[0_6px_24px_rgb(38_51_45/0.16)] transition-[opacity,translate] duration-200 motion-reduce:transition-none",
        tone.edge,
        banner.leaving && "-translate-y-1 opacity-0",
      )}
    >
      <span className="relative mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-sunken text-ink-2">
        <RadioTower aria-hidden className="size-4" />
        <span aria-hidden className={clsx("absolute -end-0.5 -top-0.5 size-2.5 rounded-full ring-2 ring-surface", tone.dot)} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-ink-2">{banner.heading}</p>
        <p className="mt-0.5 text-sm font-medium text-ink [overflow-wrap:anywhere]">{banner.title}</p>
        {banner.detail && <p className="mt-0.5 text-xs text-ink-3 [overflow-wrap:anywhere]">{banner.detail}</p>}
        {banner.incidentId && (
          <Link
            to={incidentPath(banner.incidentId)}
            onClick={() => onDismiss(banner.id)}
            className="mt-1.5 inline-block text-xs font-medium text-green-ink underline-offset-2 hover:underline"
          >
            מעבר לאירוע
          </Link>
        )}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(banner.id)}
        aria-label="סגירת ההתראה"
        className="grid size-7 shrink-0 place-items-center rounded-md text-ink-3 hover:bg-sunken hover:text-ink"
      >
        <X aria-hidden className="size-4" />
      </button>
    </div>
  );
}

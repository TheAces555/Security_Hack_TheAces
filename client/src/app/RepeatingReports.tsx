import clsx from "clsx";
import { ChevronDown, Repeat } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import { Link } from "react-router";
import { REPEAT_MIN_REPORTS, REPEAT_WINDOW_MS, findRepeatingTrends } from "@ccc/shared";
import { Num, formatTime } from "../lib/format.tsx";
import { incidentPath } from "./nav.ts";
import { useCityStore } from "./store.ts";

/** Checks once a minute whether the day changed, so the trend resets at midnight. */
const TICK_MS = 60_000;

const startOfToday = () => new Date().setHours(0, 0, 0, 0);

/**
 * "מגמת אירוע חוזר": event types that had 3+ reports within 15 minutes in this city at any point today.
 * Collapsed it shows how many types are in the trend; opened it lists every report in those bursts, linked
 * to its incident. Report times are stamped by the database's real clock, so "today" uses real time too.
 * Used by the status overview and the incident page; each passes its own card styling.
 */
export function RepeatingReports({
  className,
  iconClassName,
  mutedClassName,
}: {
  /** The card frame (border, background, radius, shadow) in the host screen's style. */
  className: string;
  iconClassName: string;
  mutedClassName: string;
}) {
  const reports = useCityStore((s) => s.reports);
  const [since, setSince] = useState(startOfToday);
  useEffect(() => {
    const t = setInterval(() => setSince(startOfToday()), TICK_MS);
    return () => clearInterval(t);
  }, []);
  const trends = useMemo(() => findRepeatingTrends(reports, since), [reports, since]);
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const titleId = useId();
  const count = trends.length;
  const minutes = REPEAT_WINDOW_MS / 60_000;

  return (
    <section aria-labelledby={titleId} className={clsx("overflow-hidden", className)}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        disabled={count === 0}
        aria-expanded={open && count > 0}
        aria-controls={panelId}
        className="flex w-full items-center gap-3 px-4 py-3 text-start disabled:cursor-default"
      >
        <span className={clsx("grid size-9 shrink-0 place-items-center rounded-lg", iconClassName)}>
          <Repeat aria-hidden className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span id={titleId} className="block text-sm font-semibold text-ink">
            מגמת אירוע חוזר
          </span>
          <span className={clsx("block text-xs", mutedClassName)}>
            {count === 0 ? (
              <>
                לא זוהו אירועים חוזרים היום
              </>
            ) : (
              <>
                {count === 1 ? "סוג אירוע אחד חזר היום" : "סוגי אירוע חזרו היום"} · לחצו לפירוט
              </>
            )}
          </span>
        </span>
        <Num className={clsx("shrink-0 text-2xl font-semibold", count > 0 ? "text-risk-high" : mutedClassName)}>{count}</Num>
        <ChevronDown aria-hidden className={clsx("size-4 shrink-0 transition-transform duration-200", mutedClassName, open && "rotate-180", count === 0 && "invisible")} />
      </button>

      {/* Height opens with the grid-rows 0fr→1fr technique; closed, the list is inert. */}
      <div
        id={panelId}
        inert={!open || count === 0}
        className={clsx("grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none", open && count > 0 ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}
      >
        <div className="min-h-0 overflow-hidden">
          {trends.map((t) => (
            <section key={t.typeKey} aria-label={`${t.typeHe}: ${t.reports.length} דיווחים`} className="border-t border-line px-4 py-2">
              <h3 className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-semibold text-ink">{t.typeHe}</span>
                <span className={clsx("text-xs", mutedClassName)}>
                  <Num>{t.reports.length}</Num> דיווחים
                </span>
              </h3>
              <ul className="mt-1">
                {t.reports.map((r) => (
                  <li key={r.id} className="flex items-baseline gap-2 py-0.5 text-xs">
                    <Num className={clsx("shrink-0", mutedClassName)}>{formatTime(r.created_at)}</Num>
                    {r.incident_id ? (
                      <Link to={incidentPath(r.incident_id)} className="min-w-0 truncate text-ink underline-offset-4 hover:underline" title={r.title_he}>
                        {r.title_he}
                      </Link>
                    ) : (
                      <span className="min-w-0 truncate text-ink" title={r.title_he}>
                        {r.title_he}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <p className={clsx("border-t border-line px-4 py-2 text-[11px]", mutedClassName)}>
            <Num>{REPEAT_MIN_REPORTS}</Num> דיווחים או יותר מאותו סוג אירוע בתוך <Num>{minutes}</Num> דקות, בכל שעה היום, בלי קשר למיקום
          </p>
        </div>
      </div>
    </section>
  );
}

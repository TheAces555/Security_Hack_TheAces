import clsx from "clsx";
import { Activity, FolderOpen, Inbox, Layers, Timer, type LucideIcon } from "lucide-react";
import type { Incident } from "@ccc/shared";
import { RepeatingReports } from "../../app/RepeatingReports.tsx";
import { Num } from "../../lib/format.tsx";

/** 00:00 of `now`'s day, in the browser's local time. */
function startOfDay(now: Date): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** "12 דק׳", "2 שע׳ 5 דק׳" */
function formatDuration(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return "פחות מדקה";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} דק׳`;
  return m ? `${h} שע׳ ${m} דק׳` : `${h} שע׳`;
}

export interface IncidentCounts {
  open: number;
  waiting: number;
  handling: number;
  today: number;
  /** Average received→resolved time of today's resolved incidents; null when none closed today. */
  average: { ms: number; count: number } | null;
}

/** Same rules as the status page: "נבלם" still counts as being handled; "today" is since local midnight. */
export function computeIncidentCounts(incidents: Incident[], now: Date): IncidentCounts {
  const since = startOfDay(now);
  let open = 0;
  let waiting = 0;
  let handling = 0;
  let today = 0;
  const durations: number[] = [];
  for (const i of incidents) {
    if (i.status !== "RESOLVED") open++;
    if (i.status === "OPEN") waiting++;
    else if (i.status === "IN_TREATMENT" || i.status === "CONTAINED") handling++;
    const created = Date.parse(i.created_at);
    if (created >= since) {
      today++;
      if (i.status === "RESOLVED" && i.resolved_at) durations.push(Math.max(0, Date.parse(i.resolved_at) - created));
    }
  }
  const average = durations.length ? { ms: durations.reduce((s, d) => s + d, 0) / durations.length, count: durations.length } : null;
  return { open, waiting, handling, today, average };
}

/** The count rows under the average, in order. */
const TILES: { key: Exclude<keyof IncidentCounts, "average">; label: string; icon: LucideIcon }[] = [
  { key: "open", label: "אירועים פתוחים", icon: FolderOpen },
  { key: "waiting", label: "ממתינים לטיפול", icon: Inbox },
  { key: "handling", label: "בטיפול", icon: Activity },
  { key: "today", label: "התקבלו היום", icon: Layers },
];

/** Side panel on "/incident": the status page's headline numbers, from the same incidents as the table. */
export function IncidentMetrics({ counts }: { counts: IncidentCounts }) {
  const { average } = counts;
  return (
    <aside aria-labelledby="metrics-title" className="flex flex-col gap-2">
      <h2 id="metrics-title" className="text-sm font-semibold text-ink">
        תמונת מצב
      </h2>

      <section aria-labelledby="avg-title" className="flex items-center gap-3 rounded-lg border border-line bg-surface p-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-sunken text-green-ink">
          <Timer aria-hidden className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 id="avg-title" className="text-xs text-ink-3">
            זמן טיפול ממוצע היום
          </h3>
          <p className="text-lg font-semibold leading-tight text-ink">{average ? <Num>{formatDuration(average.ms)}</Num> : "—"}</p>
          <p className="text-[11px] text-ink-3">
            {average ? (
              <>
                לפי <Num>{average.count}</Num> {average.count === 1 ? "אירוע שנסגר" : "אירועים שנסגרו"}
              </>
            ) : (
              "עדיין לא נסגרו אירועים היום"
            )}
          </p>
        </div>
      </section>

      <RepeatingReports className="rounded-lg border border-line bg-surface" iconClassName="bg-sunken text-green-ink" mutedClassName="text-ink-3" />

      <ul className="grid grid-cols-2 gap-2">
        {TILES.map(({ key, label, icon: Icon }) => {
          const value = counts[key];
          return (
            <li key={key} className="flex flex-col gap-1 rounded-lg border border-line bg-surface p-3">
              <span className="flex items-center gap-1.5 text-xs text-ink-3">
                <Icon aria-hidden className="size-3.5 shrink-0" />
                {label}
              </span>
              <Num className={clsx("text-xl font-semibold leading-none", value > 0 ? "text-ink" : "text-ink-3")}>{value}</Num>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}

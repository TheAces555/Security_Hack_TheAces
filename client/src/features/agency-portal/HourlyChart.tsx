import { useState } from "react";
import { Num, formatTime } from "../../lib/format.tsx";

/** One series, so no legend: the panel title names it. Time runs left to right. */
export function HourlyChart({ buckets }: { buckets: { start: Date; count: number }[] }) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...buckets.map((b) => b.count));
  const peak = buckets.reduce((best, b, n) => (b.count > buckets[best]!.count ? n : best), 0);
  const shown = buckets[active ?? peak]!;
  const range = (start: Date) => `${formatTime(start)}–${formatTime(new Date(start.getTime() + 3_600_000))}`;

  return (
    <div className="px-4 py-3">
      <p className="text-xs text-ink-3" aria-live="polite">
        {active === null && shown.count === 0 ? (
          "לא נשלחו דיווחים"
        ) : (
          <>
            {active === null && "שעת השיא "}
            <bdi dir="ltr" className="tabular-nums">{range(shown.start)}</bdi>, דיווחים: <Num className="font-semibold text-ink">{shown.count}</Num>
          </>
        )}
      </p>
      <div dir="ltr" className="mt-2 flex h-16 items-stretch gap-0.5 border-b border-line-strong" onMouseLeave={() => setActive(null)}>
        {buckets.map((b, n) => (
          <button
            key={b.start.getTime()}
            type="button"
            aria-label={`${range(b.start)}, דיווחים: ${b.count}`}
            onMouseEnter={() => setActive(n)}
            onFocus={() => setActive(n)}
            onBlur={() => setActive(null)}
            // The whole column is the hit target, not only the bar.
            className="flex min-w-0 flex-1 items-end rounded-t-sm hover:bg-sunken focus-visible:bg-sunken"
          >
            {b.count > 0 && <span className="w-full rounded-t-[3px] bg-green-ink" style={{ height: `${Math.max(8, (b.count / max) * 100)}%` }} />}
          </button>
        ))}
      </div>
      <div dir="ltr" className="mt-1 flex justify-between text-[11px] text-ink-3">
        <span dir="rtl">
          לפני <Num>{buckets.length}</Num> שעות
        </span>
        <span dir="rtl">עכשיו</span>
      </div>
    </div>
  );
}

import { useId } from 'react';
import type { EmergencyLevel } from '../types';

/**
 * "דרגה 4" emergency badge. Focusable so keyboard users get the tooltip too.
 * The text label carries the meaning; the bars and halo are decorative.
 */
export function CriticalBadge({ level = 4 }: { level?: EmergencyLevel }) {
  const tipId = useId();
  const tip = `דרגת חירום ${level} — נדרשת פעולה מיידית`;
  return (
    <span className="group relative inline-flex">
      <span
        tabIndex={0}
        aria-describedby={tipId}
        className="st-halo inline-flex items-center gap-1.5 rounded-full border border-ember/50 bg-linear-to-l from-ember-ink to-ember px-2 py-0.5 text-[11px] font-bold text-white shadow-sm outline-offset-2 focus-visible:outline-2 focus-visible:outline-ember-ink"
      >
        <span className="st-intensity flex h-3 items-end gap-[2px]" aria-hidden>
          <span className="h-[45%] w-[3px] rounded-full bg-white/90" />
          <span className="h-[75%] w-[3px] rounded-full bg-white/90" />
          <span className="h-full w-[3px] rounded-full bg-white/90" />
        </span>
        <span>
          דרגה <bdi>{level}</bdi>
        </span>
      </span>
      <span
        role="tooltip"
        id={tipId}
        className="pointer-events-none invisible absolute bottom-full start-0 z-30 mb-2 w-max max-w-56 rounded-lg bg-forest px-2.5 py-1.5 text-xs font-medium text-white opacity-0 shadow-lift transition-opacity duration-200 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100"
      >
        {tip}
      </span>
    </span>
  );
}

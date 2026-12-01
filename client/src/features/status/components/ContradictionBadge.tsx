import { useId } from 'react';

/** Persistent marker on an incident row: two of its reports disagree and need verification. */
export function ContradictionBadge() {
  const tipId = useId();
  return (
    <span className="group relative inline-flex">
      <span
        tabIndex={0}
        aria-describedby={tipId}
        className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900 outline-offset-2 focus-visible:outline-2 focus-visible:outline-amber-700"
      >
        סתירה בדיווחים
      </span>
      <span
        role="tooltip"
        id={tipId}
        className="pointer-events-none invisible absolute bottom-full start-0 z-30 mb-2 w-max max-w-56 rounded-lg bg-forest px-2.5 py-1.5 text-xs font-medium text-white opacity-0 shadow-lift transition-opacity duration-200 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100"
      >
        שני דיווחים על אירוע זה סותרים זה את זה — נדרש אימות
      </span>
    </span>
  );
}

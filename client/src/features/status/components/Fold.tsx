import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

/** Chevron button that folds / expands a section. */
export function FoldToggle({
  folded,
  onToggle,
  controls,
  label,
}: {
  folded: boolean;
  onToggle: () => void;
  /** id of the FoldBody it controls */
  controls: string;
  /** section name, for the accessible label */
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={!folded}
      aria-controls={controls}
      aria-label={folded ? `הרחבת ${label}` : `קיפול ${label}`}
      title={folded ? 'הרחבה' : 'קיפול'}
      className="grid size-8 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-paper hover:text-ink focus-visible:outline-2 focus-visible:outline-sky-ink"
    >
      <ChevronDown aria-hidden className={`size-4 transition-transform duration-300 ${folded ? '' : 'rotate-180'}`} />
    </button>
  );
}

/**
 * Collapsible body. Animates its height with grid rows (0fr ↔ 1fr); under reduced motion the
 * global rule turns the transition off. Folded content is `inert`: out of the tab order and
 * hidden from assistive tech.
 */
export function FoldBody({ id, folded, children }: { id: string; folded: boolean; children: ReactNode }) {
  return (
    <div
      id={id}
      inert={folded}
      className={`grid transition-[grid-template-rows] duration-300 ease-out ${folded ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]'}`}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

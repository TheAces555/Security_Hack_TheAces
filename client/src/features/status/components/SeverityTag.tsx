import { SEVERITY_META, STATUS_META } from '../constants';
import type { EventStatus, Severity } from '../types';

/** Severity is always icon + text + colour, never colour alone. Minimal form: no pill. */
export function SeverityTag({ severity }: { severity: Severity }) {
  const meta = SEVERITY_META[severity];
  const Icon = meta.icon;
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium ${meta.ink}`}>
      <Icon aria-hidden className="size-3.5" />
      <span>
        <span className="sr-only">חומרה: </span>
        {meta.label}
      </span>
    </span>
  );
}

export function StatusDot({ status }: { status: EventStatus }) {
  const meta = STATUS_META[status];
  // In-progress events get a pulsing ring (the ring uses currentColor = the dot color).
  return (
    <span
      aria-hidden
      className={`size-2 shrink-0 rounded-full ${meta.dot} ${status === 'in_progress' ? 'st-live-dot text-sage' : 'inline-block'}`}
    />
  );
}

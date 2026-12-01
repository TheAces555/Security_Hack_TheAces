import { SEVERITY_META, STATUS_META } from '../constants';
import type { EventStatus, Severity } from '../types';

/** Severity is always icon + text + color, never color alone. */
export function SeverityTag({ severity, size = 'md' }: { severity: Severity; size?: 'sm' | 'md' }) {
  const meta = SEVERITY_META[severity];
  const Icon = meta.icon;
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border font-semibold ${meta.tag} ${
        size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
      }`}
    >
      <Icon aria-hidden className={size === 'sm' ? 'size-3' : 'size-3.5'} />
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

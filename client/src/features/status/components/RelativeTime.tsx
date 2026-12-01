import { formatFull, relativeParts } from '../utils/time';

/** "לפני 3 דקות", with the number in <bdi> and the absolute time as a tooltip. */
export function RelativeTime({ iso, now, className }: { iso: string; now: number; className?: string }) {
  const p = relativeParts(iso, now);
  return (
    <time dateTime={iso} title={formatFull(iso)} className={className}>
      {p.before}
      {p.value && (
        <>
          {' '}
          <bdi>{p.value}</bdi> {p.after}
        </>
      )}
    </time>
  );
}

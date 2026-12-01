/** "דופק מבצעי": small decorative live-status widget. Hidden on narrow screens. */
export function OperationalPulse() {
  return (
    <div
      className="st-sheen hidden h-10 items-center gap-2.5 rounded-xl ps-1 pe-3 text-ink lg:flex"
      role="group"
      aria-label="דופק מבצעי: פעיל"
    >
      {/* Core + orbits */}
      <div aria-hidden className="relative grid size-8 shrink-0 place-items-center">
        <span className="st-orbit absolute inset-0 rounded-full border border-dashed border-sky">
          <span className="absolute -top-0.5 start-1/2 size-1.5 rounded-full bg-sky" />
        </span>
        <span className="st-orbit-rev absolute inset-1 rounded-full border border-sage/50">
          <span className="absolute -bottom-0.5 start-1/2 size-1 rounded-full bg-sage" />
        </span>
        <span className="st-core size-2 rounded-full bg-sage" />
      </div>

      <p className="text-xs leading-tight text-muted">
        דופק מבצעי
        <span className="block text-sm font-medium text-sage-ink">פעיל</span>
      </p>

      {/* Waveform */}
      <div aria-hidden className="st-wave flex h-5 items-end gap-[2px]">
        {[0.55, 0.9, 0.4, 1, 0.65, 0.8, 0.45, 0.7].map((h, i) => (
          <span
            key={i}
            style={{ height: `${h * 100}%`, ['--i' as string]: i }}
            className="w-[2px] rounded-full bg-sage"
          />
        ))}
      </div>
    </div>
  );
}

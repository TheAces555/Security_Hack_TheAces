/** "דופק מבצעי": small decorative live-status widget. Hidden on narrow screens. */
export function OperationalPulse() {
  return (
    <div
      className="st-sheen hidden items-center gap-4 rounded-2xl bg-forest px-4 py-2.5 text-white shadow-card ring-1 ring-forest-3 lg:flex"
      role="group"
      aria-label="דופק מבצעי: פעיל"
    >
      {/* Core + orbits */}
      <div aria-hidden className="relative grid size-11 shrink-0 place-items-center">
        <span className="st-orbit absolute inset-0 rounded-full border border-dashed border-sky/50">
          <span className="absolute -top-0.5 start-1/2 size-1.5 rounded-full bg-sky" />
        </span>
        <span className="st-orbit-rev absolute inset-1.5 rounded-full border border-sage/40">
          <span className="absolute -bottom-0.5 start-1/2 size-1 rounded-full bg-sage" />
        </span>
        <span className="st-core size-3 rounded-full bg-sage" />
      </div>

      <div className="leading-tight">
        <p className="text-xs text-white/70">דופק מבצעי</p>
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          <span className="size-1.5 rounded-full bg-[#b9d7ae]" aria-hidden />
          פעיל
        </p>
      </div>

      {/* Waveform */}
      <div aria-hidden className="st-wave flex h-7 items-end gap-[3px]">
        {[0.55, 0.9, 0.4, 1, 0.65, 0.8, 0.45, 0.7].map((h, i) => (
          <span
            key={i}
            style={{ height: `${h * 100}%`, ['--i' as string]: i }}
            className="w-[3px] rounded-full bg-linear-to-t from-sage to-sky"
          />
        ))}
      </div>
    </div>
  );
}

/** Shared UI primitives. Teams compose screens from these and the theme tokens. */
import clsx from "clsx";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { RISK_LEVEL_HE, SERVICE_STATUS_HE, type RiskLevel, type ServiceStatus } from "@ccc/shared";
import { Num } from "../lib/format.tsx";

const RISK_STYLE: Record<RiskLevel, { bg: string; glyph: string }> = {
  critical: { bg: "bg-risk-critical", glyph: "ק" },
  high: { bg: "bg-risk-high", glyph: "ג" },
  medium: { bg: "bg-risk-medium", glyph: "ב" },
  low: { bg: "bg-risk-low", glyph: "נ" },
};

const riskNumber = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 2 });
export const formatRiskValue = (value: number) => riskNumber.format(value);

/** Risk level as a square with a Hebrew initial (ק/ג/ב/נ), never colour alone. */
export function RiskGlyph({ level, size = "md" }: { level: RiskLevel; size?: "sm" | "md" }) {
  return (
    <span
      role="img"
      aria-label={`סיכון ${RISK_LEVEL_HE[level]}`}
      title={`סיכון ${RISK_LEVEL_HE[level]}`}
      className={clsx(
        "inline-grid shrink-0 place-items-center rounded-sm font-semibold leading-none text-white",
        RISK_STYLE[level].bg,
        size === "sm" ? "size-5 text-[11px]" : "size-6 text-xs",
      )}
    >
      {RISK_STYLE[level].glyph}
    </span>
  );
}

/** Score + level, e.g. [ק] 84 קריטי */
export function RiskScore({ score, band }: { score: number | null; band: RiskLevel | null }) {
  if (score === null || band === null) return <span className="text-xs text-ink-3">ציון לא ידוע</span>;
  return (
    <span className="inline-flex items-center gap-2">
      <RiskGlyph level={band} size="sm" />
      <Num className="font-semibold text-ink">{formatRiskValue(score)}</Num>
      <span className="text-xs text-ink-3">{RISK_LEVEL_HE[band]}</span>
    </span>
  );
}

const STATUS_MARK: Record<ServiceStatus, string> = {
  OK: "bg-status-ok rounded-full",
  RECOVERING: "bg-status-recovering rounded-full",
  DEGRADED: "bg-status-degraded rounded-[2px]",
  AT_RISK: "bg-status-at-risk rounded-[2px] rotate-45",
  DOWN: "bg-status-down rounded-[2px] rotate-45 ring-2 ring-status-down/25",
};

/** Service status: shape + colour + Hebrew label. */
export function ServiceStatusMark({ status, label = true }: { status: ServiceStatus; label?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 text-xs text-ink-2">
      <span aria-hidden className={clsx("size-2 shrink-0", STATUS_MARK[status])} />
      {label ? SERVICE_STATUS_HE[status] : <span className="sr-only">{SERVICE_STATUS_HE[status]}</span>}
    </span>
  );
}

export function Panel({ title, action, children, className, bodyClassName }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string }) {
  return (
    <section className={clsx("flex min-h-0 flex-col rounded-lg border border-line bg-surface", className)}>
      {title && (
        <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <h2 className="text-sm font-semibold text-ink">{title}</h2>
          {action}
        </header>
      )}
      <div className={clsx("min-h-0 flex-1", bodyClassName)}>{children}</div>
    </section>
  );
}

export function Button({ variant = "secondary", className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "quiet" }) {
  return (
    <button
      type="button"
      {...props}
      className={clsx(
        "inline-flex h-9 items-center justify-center gap-2 rounded-md px-4 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        variant === "primary" && "bg-ink text-paper hover:bg-ink-2",
        variant === "secondary" && "border border-line-strong bg-surface text-ink hover:bg-sunken",
        variant === "quiet" && "text-ink-2 hover:bg-sunken hover:text-ink",
        className,
      )}
    />
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="px-4 py-8 text-center text-sm text-ink-3">{children}</p>;
}

export function PageHeader({ title, owner, children }: { title: string; owner?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold text-ink">{title}</h1>
        {owner && <p className="mt-0.5 text-xs text-ink-3">מסך בסיסי שמציג את נתוני העיר מהמערכת. את המסך המלא בונה {owner}</p>}
      </div>
      {children}
    </div>
  );
}

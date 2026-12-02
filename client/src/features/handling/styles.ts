import type { RiskDisplayLevel, ServiceStatus } from "@ccc/shared";

/** Form control style shared by the handling screens (theme tokens only). */
export const field =
  "h-9 rounded-lg border border-line-strong bg-surface px-2.5 text-sm text-ink transition-colors hover:border-ink-3 focus:border-green-ink focus:outline-none disabled:opacity-60";

/** Compact control for inline row actions. */
export const fieldSm =
  "h-8 rounded-lg border border-line bg-surface px-2 text-xs text-ink transition-colors hover:border-line-strong focus:border-green-ink focus:outline-none disabled:opacity-60";

/** Severity colours of an incident, from the shared risk tokens. Full class names so Tailwind finds them. */
export const RISK_TONE: Record<RiskDisplayLevel, { text: string; wash: string; border: string; bar: string; row: string }> = {
  critical: { text: "text-risk-critical", wash: "bg-risk-critical/[0.06]", border: "border-risk-critical/25", bar: "bg-risk-critical", row: "bg-risk-critical/[0.05] hover:bg-risk-critical/[0.1]" },
  high: { text: "text-risk-high", wash: "bg-risk-high/[0.06]", border: "border-risk-high/25", bar: "bg-risk-high", row: "bg-risk-high/[0.05] hover:bg-risk-high/[0.1]" },
  medium: { text: "text-risk-medium", wash: "bg-risk-medium/[0.07]", border: "border-risk-medium/25", bar: "bg-risk-medium", row: "bg-risk-medium/[0.06] hover:bg-risk-medium/[0.11]" },
  low: { text: "text-risk-low", wash: "bg-risk-low/[0.08]", border: "border-risk-low/30", bar: "bg-risk-low", row: "bg-risk-low/[0.07] hover:bg-risk-low/[0.12]" },
  unknown: { text: "text-ink-3", wash: "bg-surface", border: "border-line", bar: "bg-line", row: "hover:bg-sunken" },
};

/** Start-edge stripe per service status. */
export const SERVICE_EDGE: Record<ServiceStatus, string> = {
  OK: "border-s-status-ok",
  RECOVERING: "border-s-status-recovering",
  DEGRADED: "border-s-status-degraded",
  AT_RISK: "border-s-status-at-risk",
  DOWN: "border-s-status-down",
};

export const SURFACE = "rounded-2xl border border-line bg-surface";

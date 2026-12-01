import type { ReactNode } from "react";

const timeFmt = new Intl.DateTimeFormat("he-IL", { hour: "2-digit", minute: "2-digit" });
const dateTimeFmt = new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
const numberFmt = new Intl.NumberFormat("he-IL");

export const formatTime = (iso: string | Date) => timeFmt.format(new Date(iso));
export const formatDateTime = (iso: string | Date) => dateTimeFmt.format(new Date(iso));
export const formatNumber = (n: number) => numberFmt.format(n);

/** "לפני 12 דק'" relative to `now` (the city clock when available). */
export function formatRelative(iso: string, now: Date): string {
  const min = Math.round((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return "עכשיו";
  if (min < 60) return `לפני ${min} דק׳`;
  const h = Math.floor(min / 60);
  return h < 24 ? `לפני ${h} שע׳ ${min % 60} דק׳` : formatDateTime(iso);
}

/** Numbers, codes and times inside Hebrew text: isolated so RTL does not reorder them. */
export function Num({ children, className }: { children: ReactNode; className?: string }) {
  return <bdi className={["tabular-nums", className].filter(Boolean).join(" ")}>{children}</bdi>;
}

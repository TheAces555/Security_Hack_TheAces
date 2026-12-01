// move to app shell (Foundation) after merge
import {
  ChartColumn,
  FileText,
  LayoutDashboard,
  ListChecks,
  Map,
  Radio,
  Settings,
  ShieldCheck,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { CurrentUnit } from '../auth/useCurrentUnit';

interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  active?: boolean;
  badge?: number;
}

export function StatusSidebar({
  unit,
  opsRoomCount,
  uptimePercent,
}: {
  unit: CurrentUnit;
  opsRoomCount: number;
  uptimePercent: number | undefined;
}) {
  const items: NavItem[] = [
    { id: 'status', label: 'תמונת מצב', icon: LayoutDashboard, active: true },
    { id: 'ops', label: 'חדר מבצעים', icon: Radio, badge: opsRoomCount },
    { id: 'events', label: 'אירועים', icon: ListChecks },
    { id: 'forces', label: 'כוחות וצוותים', icon: Users },
    { id: 'map', label: 'מפה מבצעית', icon: Map },
    { id: 'reports', label: 'דוחות ותחקירים', icon: FileText },
    { id: 'settings', label: 'הגדרות מערכת', icon: Settings },
  ];

  return (
    <aside
      aria-label="ניווט ראשי"
      className="sticky top-0 flex h-dvh w-[4.25rem] shrink-0 flex-col bg-forest text-white lg:w-64"
    >
      {/* Logo */}
      <div className="flex items-center gap-3 px-3 pt-5 pb-6 lg:px-5">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-linear-to-br from-sage to-forest-3 shadow-inner ring-1 ring-white/15">
          <ShieldCheck aria-hidden className="size-5" />
        </span>
        <span className="hidden leading-tight lg:block">
          <span className="block text-sm font-bold">מרכז שליטה אחוד</span>
          <span className="block text-[11px] text-white/65">Unified Crisis Command</span>
        </span>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 lg:px-3">
        <ul className="space-y-1">
          {items.map((item) => {
            const Icon = item.icon;
            const base =
              'group relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky max-lg:justify-center';
            const content = (
              <>
                {item.active && <span aria-hidden className="absolute inset-y-2 start-0 w-1 rounded-full bg-sage" />}
                <Icon aria-hidden className="size-5 shrink-0" />
                <span className="hidden flex-1 text-start lg:inline">{item.label}</span>
                {item.badge ? (
                  <span className="grid min-w-5 place-items-center rounded-full bg-ember px-1.5 text-[11px] font-bold text-white max-lg:absolute max-lg:-top-0.5 max-lg:end-0.5">
                    <bdi>{item.badge}</bdi>
                    <span className="sr-only"> אירועים פעילים</span>
                  </span>
                ) : null}
              </>
            );
            return (
              <li key={item.id}>
                {item.active ? (
                  <a
                    href="/status"
                    aria-current="page"
                    aria-label={item.label}
                    title={item.label}
                    className={`${base} bg-white/10 font-semibold text-white`}
                  >
                    {content}
                  </a>
                ) : (
                  // Other screens belong to other teams; their routes are not wired yet.
                  <button
                    type="button"
                    aria-disabled="true"
                    aria-label={`${item.label} (בקרוב)`}
                    title={`${item.label} – בקרוב`}
                    className={`${base} cursor-not-allowed text-white/75 hover:bg-white/5 hover:text-white`}
                  >
                    {content}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Footer: system status + shift manager */}
      <div className="space-y-3 border-t border-white/10 p-2 pb-4 lg:p-4">
        <div className="hidden rounded-xl bg-white/5 p-3 text-xs lg:block">
          <div className="flex items-center justify-between">
            <span className="text-white/70">מצב מערכת</span>
            <span className="flex items-center gap-1.5 font-semibold text-[#cfe3c9]">
              <span className="st-live-dot size-1.5 rounded-full bg-sage text-sage" aria-hidden />
              תקין
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between">
            <span className="text-white/70">זמינות</span>
            <span className="flex items-center gap-1 font-semibold">
              <ChartColumn aria-hidden className="size-3.5 text-white/60" />
              <bdi>{uptimePercent !== undefined ? `${uptimePercent}%` : '—'}</bdi>
            </span>
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-white/70">
            <ShieldCheck aria-hidden className="size-3.5 text-sage" />
            חיבור מאובטח
          </div>
        </div>

        <div className="flex items-center gap-3 max-lg:justify-center" title={`${unit.userName} · ${unit.role}`}>
          <span
            aria-hidden
            className="grid size-9 shrink-0 place-items-center rounded-full bg-brown text-sm font-bold ring-2 ring-white/15"
          >
            {unit.userName.charAt(0)}
          </span>
          <span className="hidden min-w-0 leading-tight lg:block">
            <span className="block truncate text-sm font-semibold">{unit.userName}</span>
            <span className="block truncate text-[11px] text-white/65">{unit.role}</span>
          </span>
          <span className="sr-only lg:hidden">
            {unit.userName}, {unit.role}
          </span>
        </div>
      </div>
    </aside>
  );
}

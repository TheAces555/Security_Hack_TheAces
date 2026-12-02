import clsx from "clsx";
import { Check, Minus, TrendingDown, TrendingUp, UserRound } from "lucide-react";
import { HANDLING_STATUSES, INCIDENT_STATUS_HE, RISK_LEVEL_HE, TREND_HE, handlingStatus, riskLevel, type Incident, type IncidentDetailsResponse, type IncidentStatus, type Trend } from "@ccc/shared";
import { Button } from "../../app/ui.tsx";
import { formatDateTime } from "../../lib/format.tsx";
import { handlingApi, run } from "./actions.ts";
import { RISK_TONE, fieldSm } from "./styles.ts";

const TREND_ICON: Record<Trend, { icon: typeof TrendingUp; tone: string }> = {
  ESCALATING: { icon: TrendingUp, tone: "text-risk-high" },
  STABLE: { icon: Minus, tone: "text-ink-2" },
  IMPROVING: { icon: TrendingDown, tone: "text-status-ok" },
};

/** Risk score as a ring that fills with the score, in the incident's severity colour. */
function RiskDial({ score }: { score: number | null }) {
  if (score === null) return <p className="grid size-28 shrink-0 place-items-center rounded-full border border-line text-xs text-ink-3">ציון לא ידוע</p>;
  const level = riskLevel(score);
  const r = 40;
  const c = 2 * Math.PI * r;
  return (
    <div className={clsx("relative grid size-28 shrink-0 place-items-center", RISK_TONE[level].text)} role="img" aria-label={`ציון סיכון ${score} מתוך 100, ${RISK_LEVEL_HE[level]}`}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={r} fill="none" stroke="currentColor" strokeOpacity="0.14" strokeWidth="9" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={`${(Math.max(0, Math.min(100, score)) / 100) * c} ${c}`}
          className="transition-[stroke-dasharray] duration-700 ease-out motion-reduce:transition-none"
        />
      </svg>
      <div className="text-center leading-none">
        <span className="block text-3xl font-bold tabular-nums">
          <bdi>{score}</bdi>
        </span>
        <span className="mt-1 block text-xs font-medium">{RISK_LEVEL_HE[level]}</span>
      </div>
    </div>
  );
}

/**
 * The incident's progress as a three-step track (התקבל → בטיפול → טופל). Commanders move it by clicking a step;
 * the last step ("טופל") opens the closing checklist instead of closing right away.
 */
function StatusTrack({ status, editable, onPick }: { status: IncidentStatus; editable: boolean; onPick: (s: IncidentStatus) => void }) {
  const current = HANDLING_STATUSES.indexOf(handlingStatus(status));
  return (
    <ol className="grid grid-cols-3" aria-label="שלב הטיפול באירוע">
      {HANDLING_STATUSES.map((s, i) => {
        const done = i < current;
        const here = i === current;
        return (
          <li key={s} className="relative flex flex-col items-center">
            {/* connector to the previous step (RTL: it runs toward the start edge) */}
            {i > 0 && <span aria-hidden className={clsx("absolute top-3.5 end-1/2 h-0.5 w-full -translate-y-1/2", i <= current ? "bg-green-ink" : "bg-line-strong")} />}
            <button
              type="button"
              disabled={!editable || here}
              onClick={() => onPick(s)}
              aria-current={here ? "step" : undefined}
              title={editable ? (here ? "השלב הנוכחי" : `העברה לשלב: ${INCIDENT_STATUS_HE[s]}`) : "רק מפקד/ת האירוע משנה שלב"}
              className={clsx(
                "relative z-10 grid size-7 place-items-center rounded-full border-2 transition-[transform,background-color,border-color]",
                done && "border-green-ink bg-green-ink text-white",
                here && "scale-110 border-green-ink bg-surface ring-4 ring-green-ink/15",
                !done && !here && "border-line-strong bg-surface",
                editable && !here && "cursor-pointer hover:scale-110 hover:border-green-ink",
                !editable && "cursor-default",
              )}
            >
              {done ? <Check aria-hidden className="size-3.5" strokeWidth={3} /> : here ? <span aria-hidden className="size-2.5 rounded-full bg-green-ink" /> : null}
              <span className="sr-only">{INCIDENT_STATUS_HE[s]}</span>
            </button>
            <span aria-hidden className={clsx("mt-2 text-xs", here ? "font-semibold text-ink" : done ? "text-ink-2" : "text-ink-3")}>
              {INCIDENT_STATUS_HE[s]}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function IncidentHero({
  incident,
  category,
  startedAt,
  isCommander,
  details,
  onClose,
}: {
  incident: Incident;
  category: string;
  startedAt: string | null;
  isCommander: boolean;
  details: IncidentDetailsResponse | null;
  onClose: () => void;
}) {
  const level = riskLevel(incident.risk_score);
  const tone = RISK_TONE[level];
  const trend = TREND_ICON[incident.trend];
  const TrendIcon = trend.icon;
  const resolved = incident.status === "RESOLVED";

  const pick = (next: IncidentStatus) => {
    if (next === "RESOLVED") onClose();
    else void run(() => handlingApi.setStatus(incident.id, next), `הסטטוס עודכן: ${INCIDENT_STATUS_HE[next]}`);
  };

  return (
    <header className={clsx("overflow-hidden rounded-3xl border", tone.border, tone.wash)}>
      <div className="flex flex-col-reverse gap-5 p-5 sm:flex-row sm:items-center sm:p-7">
        <div className="min-w-0 flex-1">
          <p className={clsx("text-sm font-semibold", tone.text)}>{category}</p>
          <h1 className="mt-1 text-2xl font-bold leading-tight text-ink [overflow-wrap:anywhere] sm:text-[1.75rem]">{incident.title_he}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-surface/80 px-2.5 py-1 text-ink-2">
              {startedAt ? <>התחיל <bdi className="font-medium text-ink">{formatDateTime(startedAt)}</bdi></> : "מועד התחלה לא ידוע"}
            </span>
            <span className={clsx("inline-flex items-center gap-1 rounded-full bg-surface/80 px-2.5 py-1 font-medium", trend.tone)}>
              <TrendIcon aria-hidden className="size-3.5" />
              {TREND_HE[incident.trend]}
            </span>
            {incident.affected_service_keys.length > 0 && (
              <span className="rounded-full bg-surface/80 px-2.5 py-1 text-ink-2">
                <bdi className="font-medium text-ink">{incident.affected_service_keys.length}</bdi> שירותים מושפעים
              </span>
            )}
          </div>
        </div>
        <RiskDial score={incident.risk_score} />
      </div>

      <div className="flex flex-col gap-5 border-t border-ink/[0.06] bg-surface/70 px-5 py-5 sm:px-7 lg:flex-row lg:items-center lg:gap-10">
        <div className="min-w-0 lg:max-w-md lg:flex-1">
          <StatusTrack status={incident.status} editable={isCommander} onPick={pick} />
        </div>

        <div className="flex flex-wrap items-center gap-3 lg:ms-auto">
          <label className="flex items-center gap-2 text-xs text-ink-3">
            <span className="grid size-8 place-items-center rounded-full bg-sunken text-ink-2">
              <UserRound aria-hidden className="size-4" />
            </span>
            <span className="sr-only">אחראי על האירוע</span>
            <select
              className={clsx(fieldSm, "min-w-40 text-sm")}
              value={incident.owner_user_id ?? ""}
              disabled={!isCommander || !details}
              title={isCommander ? "אחראי על האירוע" : "רק מפקד/ת האירוע משייך/ת אחראי"}
              onChange={(e) => void run(() => handlingApi.setOwner(incident.id, e.target.value || null), "האחראי עודכן")}
            >
              <option value="">ללא אחראי</option>
              {details?.cityUsers.map((u) => (
                <option key={u.userId} value={u.userId}>
                  {u.fullName}
                </option>
              ))}
            </select>
          </label>
          {isCommander && !resolved && (
            <Button variant="primary" className="rounded-lg" onClick={onClose}>
              סגירת האירוע
            </Button>
          )}
        </div>
      </div>
      {!isCommander && <p className="border-t border-ink/[0.06] bg-surface/70 px-5 py-2 text-xs text-ink-3 sm:px-7">שינוי שלב, שיוך אחראי וסגירה: מפקד/ת האירוע בלבד</p>}
    </header>
  );
}

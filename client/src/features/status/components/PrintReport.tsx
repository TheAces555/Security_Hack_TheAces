import { useEffect, useMemo, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  HANDLING_STATUSES,
  INCIDENT_STATUS_HE,
  REPEAT_MIN_REPORTS,
  REPEAT_WINDOW_MS,
  RISK_LEVEL_HE,
  directRiskServiceKeys,
  findRepeatingTrends,
  type Incident,
  type IncidentRiskResult,
  type Report,
  type ServiceNode,
} from '@ccc/shared';
import { formatRiskValue } from '../../../app/ui';
import { Num, formatDateTime } from '../../../lib/format';
import { formatDuration } from '../utils/summary';
import { handlingMs, incidentsInRange, summarizeIncidents, toYmd, type ReportRange } from '../utils/reportData';
import type { ReportKind } from './ReportDialog';

interface Props {
  kind: ReportKind;
  range: ReportRange;
  city: { name_he: string; city_code: string };
  incidents: Incident[];
  reports: Report[];
  serviceNodes: ServiceNode[];
  /** The city risk assessment: risk level, score and affected services, as on screen. */
  risks: ReadonlyMap<string, IncidentRiskResult>;
  /** Called once the print window closes (saved, printed or cancelled). */
  onDone: () => void;
}

const TITLE: Record<ReportKind, string> = { events: 'דוח אירועים', trends: 'דוח אירועים חוזרים' };

/** The header shows full dates with the year, since a report may span days or be read much later. */
const fullDateTime = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const full = (ms: number) => fullDateTime.format(new Date(ms));

/**
 * Renders the report into a print-only layer on <body> and opens the browser's print window, where the
 * user picks "Save as PDF". status.css hides the app while printing and hides this layer on screen.
 */
export function PrintReport({ kind, range, city, incidents, reports, serviceNodes, risks, onDone }: Props) {
  useEffect(() => {
    // The saved PDF is named after the document title.
    const previous = document.title;
    const day = (ms: number) => toYmd(new Date(ms));
    const span = day(range.from) === day(range.to) ? day(range.from) : `${day(range.from)}–${day(range.to)}`;
    document.title = `${TITLE[kind]} ${city.name_he} ${span}`;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      document.title = previous;
      onDone();
    };
    window.addEventListener('afterprint', finish);
    // Wait one frame so the report is laid out (and fonts applied) before the print window opens.
    const frame = requestAnimationFrame(() => window.print());
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('afterprint', finish);
      document.title = previous;
    };
    // Runs once per report.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return createPortal(
    <div className="print-root" dir="rtl" lang="he">
      <header className="pr-header">
        <div>
          <h1>{TITLE[kind]}</h1>
          <p className="pr-city">
            עיריית {city.name_he} · <Num>{city.city_code}</Num>
          </p>
        </div>
        <dl className="pr-meta">
          <div>
            <dt>טווח</dt>
            <dd>
              <Num>{full(range.from)}</Num> – <Num>{full(range.to)}</Num>
            </dd>
          </div>
          <div>
            <dt>הופק</dt>
            <dd>
              <Num>{full(Date.now())}</Num>
            </dd>
          </div>
        </dl>
      </header>
      {kind === 'events' ? (
        <EventsReport range={range} incidents={incidents} serviceNodes={serviceNodes} risks={risks} />
      ) : (
        <TrendsReport range={range} reports={reports} />
      )}
    </div>,
    document.body,
  );
}

function EventsReport({ range, incidents, serviceNodes, risks }: { range: ReportRange; incidents: Incident[]; serviceNodes: ServiceNode[]; risks: ReadonlyMap<string, IncidentRiskResult> }) {
  const list = useMemo(() => incidentsInRange(incidents, range.from, range.to), [incidents, range]);
  const summary = summarizeIncidents(list, risks);
  const serviceName = new Map(serviceNodes.map((n) => [n.key, n.name_he]));

  return (
    <>
      <section className="pr-summary" aria-label="סיכום">
        <Stat label="אירועים בטווח" value={summary.total} />
        <Stat label="קריטיים" value={summary.critical} />
        <Stat label="בחומרה גבוהה" value={summary.high} />
        {HANDLING_STATUSES.map((s) => (
          <Stat key={s} label={INCIDENT_STATUS_HE[s]} value={summary.byStatus[s]} />
        ))}
        <Stat
          label={`זמן טיפול ממוצע${summary.closedCount ? ` (${summary.closedCount} שנסגרו)` : ''}`}
          value={summary.averageHandlingMs === null ? '—' : formatDuration(summary.averageHandlingMs)}
        />
      </section>

      {list.length === 0 ? (
        <p className="pr-empty">לא התקבלו אירועים בטווח הזה</p>
      ) : (
        <table className="pr-table pr-events">
          <thead>
            <tr>
              <th>#</th>
              <th>אירוע</th>
              <th>סיכון</th>
              <th>סטטוס</th>
              <th>התקבל</th>
              <th>נסגר · זמן טיפול</th>
              <th>שירותים מושפעים</th>
            </tr>
          </thead>
          <tbody>
            {list.map((i, n) => {
              const ms = handlingMs(i);
              const risk = risks.get(i.id);
              const level = risk?.band ?? 'unknown';
              const services = directRiskServiceKeys(risk);
              return (
                <tr key={i.id}>
                  <td className="pr-num">
                    <Num>{n + 1}</Num>
                  </td>
                  <td className="pr-title">{i.title_he}</td>
                  <td className={`pr-nowrap pr-risk-${level}`}>
                    {risk?.score == null || level === 'unknown' ? 'לא ידוע' : <><Num>{formatRiskValue(risk.score)}</Num> · {RISK_LEVEL_HE[level]}</>}
                  </td>
                  <td className="pr-nowrap">{INCIDENT_STATUS_HE[i.status]}</td>
                  <td className="pr-nowrap">
                    <Num>{formatDateTime(i.created_at)}</Num>
                  </td>
                  <td className="pr-nowrap">
                    {ms === null || !i.resolved_at ? (
                      '—'
                    ) : (
                      <>
                        <Num>{formatDateTime(i.resolved_at)}</Num>
                        <br />
                        <Num>{formatDuration(ms)}</Num>
                      </>
                    )}
                  </td>
                  <td>{services.length ? services.map((k) => serviceName.get(k) ?? k).join(', ') : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}

function TrendsReport({ range, reports }: { range: ReportRange; reports: Report[] }) {
  const trends = useMemo(() => findRepeatingTrends(reports, range.from, range.to), [reports, range]);
  return (
    <>
      <p className="pr-rule">
        סוג אירוע נכנס למגמה כשהתקבלו ממנו <Num>{REPEAT_MIN_REPORTS}</Num> דיווחים או יותר בתוך <Num>{REPEAT_WINDOW_MS / 60_000}</Num> דקות, בלי קשר
        למיקום. מוצגים כל הדיווחים שהיו חלק ממגמה.
      </p>
      <section className="pr-summary" aria-label="סיכום">
        <Stat label="סוגי אירוע במגמה" value={trends.length} />
        <Stat label="דיווחים במגמות" value={trends.reduce((s, t) => s + t.reports.length, 0)} />
      </section>
      {trends.length === 0 ? (
        <p className="pr-empty">לא זוהו אירועים חוזרים בטווח הזה</p>
      ) : (
        trends.map((t) => (
          <section key={t.typeKey} className="pr-trend">
            <h2>
              {t.typeHe} · <Num>{t.reports.length}</Num> דיווחים
            </h2>
            <table className="pr-table pr-trend-table">
              <thead>
                <tr>
                  <th>התקבל</th>
                  <th>דיווח</th>
                </tr>
              </thead>
              <tbody>
                {[...t.reports].reverse().map((r) => (
                  <tr key={r.id}>
                    <td className="pr-nowrap">
                      <Num>{formatDateTime(r.created_at)}</Num>
                    </td>
                    <td className="pr-title">{r.title_he}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))
      )}
    </>
  );
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="pr-stat">
      <span className="pr-stat-value">{typeof value === 'number' ? <Num>{value}</Num> : value}</span>
      <span className="pr-stat-label">{label}</span>
    </div>
  );
}

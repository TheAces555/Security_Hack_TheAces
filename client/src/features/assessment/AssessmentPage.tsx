import { useMemo, useState } from "react";
import { DOMAIN_HE } from "@ccc/shared";
import { useAuth } from "../../app/auth.ts";
import { openIncident } from "../../app/nav.ts";
import { useCityStore } from "../../app/store.ts";
import { toast } from "../../app/toast.tsx";
import { Button, EmptyState, PageHeader, Panel, RiskScore, ServiceStatusMark } from "../../app/ui.tsx";
import { api, ApiError } from "../../lib/api.ts";
import { Num } from "../../lib/format.tsx";

/** "הערכת מצב" (Team C): headline figures, incident prioritization, contradictions, briefing and AI recommendations. */
export function AssessmentPage() {
  const { incidents, serviceNodes, tasks, contradictions, briefings } = useCityStore();
  const isCommander = useAuth((s) => s.me?.profile.role === "city_commander");
  const [busy, setBusy] = useState(false);

  const briefing = useMemo(() => [...briefings].sort((a, b) => b.created_at.localeCompare(a.created_at))[0], [briefings]);
  const openIncidents = useMemo(() => [...incidents].filter((i) => i.status !== "RESOLVED").sort((a, b) => b.risk_score - a.risk_score), [incidents]);
  const openContradictions = useMemo(() => contradictions.filter((c) => !c.resolved), [contradictions]);
  const impacted = serviceNodes.filter((n) => n.status !== "OK");

  const figures = [
    { label: "אירועים פתוחים", value: openIncidents.length },
    { label: "שירותים שאינם תקינים", value: impacted.length },
    { label: "משימות קריטיות בלי צוות", value: tasks.filter((t) => t.priority === "CRITICAL" && !t.assigned_resource_id && t.status !== "DONE").length },
    { label: "דיווחים סותרים לבירור", value: openContradictions.length },
  ];

  async function generateBriefing() {
    setBusy(true);
    try {
      await api.post("/briefing");
      toast("תדריך מצב חדש נוצר", { tone: "success" });
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "יצירת התדריך נכשלה", { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function approveOption(optionId: string) {
    if (!briefing) return;
    setBusy(true);
    try {
      await api.post("/decision", { briefingId: briefing.id, optionId });
      toast("ההחלטה אושרה ונפתחה משימה", { tone: "success" });
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "אישור ההחלטה נכשל", { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-5 p-6">
      <PageHeader title="הערכת מצב" owner="צוות C">
        <Button variant="primary" onClick={generateBriefing} disabled={busy}>
          יצירת תדריך AI
        </Button>
      </PageHeader>

      <dl className="grid grid-cols-2 rounded-lg border border-line bg-surface md:grid-cols-4">
        {figures.map((f) => (
          <div key={f.label} className="border-line px-5 py-4 [&:not(:last-child)]:border-e">
            <dd className="text-2xl font-semibold leading-none"><Num>{f.value}</Num></dd>
            <dt className="mt-2 text-xs text-ink-3">{f.label}</dt>
          </div>
        ))}
      </dl>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="flex flex-col gap-5">
          <Panel title="תדריך אחרון" action={briefing && <span className="text-xs text-ink-3">{briefing.generated_by === "AI" ? "נוצר בבינה מלאכותית" : "נוצר לפי כללים"}</span>}>
            {!briefing ? (
              <EmptyState>עדיין אין תדריך. לחצו על "יצירת תדריך AI".</EmptyState>
            ) : (
              <div className="flex flex-col gap-4 p-4 text-sm leading-relaxed">
                <p className="text-base">{briefing.payload.summary_he}</p>
                <Section title="עובדות" items={briefing.payload.facts?.map((f) => f.text_he)} />
                <Section title="הנחות שלא אומתו" items={briefing.payload.assumptions?.map((f) => f.text_he)} />
                <Section title="תחזית" items={briefing.payload.predictions?.map((p) => `בעוד ${p.in_minutes} דק׳: ${p.text_he}`)} />
              </div>
            )}
          </Panel>

          <Panel title="המלצות מערכת">
            {!briefing?.payload.options?.length ? (
              <EmptyState>אין כרגע המלצות פעילות</EmptyState>
            ) : (
              <ul className="flex flex-col gap-3 p-4">
                {briefing.payload.options.map((o) => (
                  <li key={o.id} className="rounded-md border border-line p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-ink">{o.title_he}</p>
                        <p className="mt-1 text-sm text-ink-2">{o.description_he}</p>
                        <Section title="יתרונות" items={o.pros_he} />
                        <Section title="חסרונות / מידע חסר" items={o.cons_he} />
                      </div>
                      {isCommander && (
                        <Button variant="primary" className="shrink-0" disabled={busy} onClick={() => approveOption(o.id)}>
                          אישור
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="תעדוף אירועים">
            {!openIncidents.length ? (
              <EmptyState>אין אירועים פתוחים</EmptyState>
            ) : (
              <table className="w-full text-sm">
                <tbody>
                  {openIncidents.map((i) => (
                    <tr key={i.id} className="cursor-pointer border-b border-line last:border-b-0 hover:bg-sunken" onClick={() => openIncident(i.id)}>
                      <td className="px-4 py-2.5">{i.title_he}</td>
                      <td className="px-4 py-2.5 text-xs text-ink-3">{i.domains.map((d) => DOMAIN_HE[d]).join(", ")}</td>
                      <td className="px-4 py-2.5 text-end"><RiskScore score={i.risk_score} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Panel>
        </div>

        <div className="flex flex-col gap-5">
          <Panel title="שירותים קריטיים">
            <ul>
              {[...serviceNodes]
                .sort((a, b) => Number(a.status === "OK") - Number(b.status === "OK") || b.criticality - a.criticality)
                .map((n) => (
                  <li key={n.id} className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5 last:border-b-0">
                    <span>{n.name_he}</span>
                    <ServiceStatusMark status={n.status} />
                  </li>
                ))}
            </ul>
          </Panel>

          <Panel title="דיווחים סותרים לבירור">
            {!openContradictions.length ? (
              <EmptyState>אין סתירות פתוחות</EmptyState>
            ) : (
              <ul>
                {openContradictions.map((c) => (
                  <li key={c.id} className="cursor-pointer border-b border-line px-4 py-2.5 text-sm last:border-b-0 hover:bg-sunken" onClick={() => openIncident(c.incident_id)}>
                    {c.description_he}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

function Section({ title, items }: { title: string; items?: string[] }) {
  if (!items?.length) return null;
  return (
    <div className="mt-2">
      <h3 className="mb-1 text-xs font-semibold text-ink-2">{title}</h3>
      <ul className="list-disc ps-5 marker:text-ink-3">
        {items.map((t) => <li key={t}>{t}</li>)}
      </ul>
    </div>
  );
}

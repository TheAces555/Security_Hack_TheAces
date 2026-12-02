import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { RESOURCE_TYPE_HE, type CityResourceAllocation, type IncidentResourcePlan, type Resource, type ResourceProposal, type ResourceShortage } from "@ccc/shared";
import { useAuth } from "../../app/auth.ts";
import { incidentPath } from "../../app/nav.ts";
import { useCityStore } from "../../app/store.ts";
import { Button, EmptyState, Panel } from "../../app/ui.tsx";
import { api } from "../../lib/api.ts";
import { formatTime, Num } from "../../lib/format.tsx";
import { handlingApi, run } from "../handling/actions.ts";

const numbers = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 2 });
const shortageText: Record<ResourceShortage["reason"], string> = {
  no_compatible_resource: "אין במלאי משאב מסוג מתאים",
  unavailable_or_at_capacity: "המשאבים המתאימים אינם זמינים או שקיבולתם תפוסה",
  resource_data_missing: "חסרים נתוני זמינות או קיבולת למשאב מתאים",
};

export function ResourceAllocationPanel({ cityId }: { cityId: string }) {
  const { tasks, resources, incidents, reports, serviceNodes, timeline } = useCityStore();
  const role = useAuth((state) => state.me?.profile.role);
  const [data, setData] = useState<CityResourceAllocation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [approving, setApproving] = useState<string | null>(null);
  const refresh = () => setRevision((value) => value + 1);

  useEffect(() => {
    let cancelled = false;
    let pending = false;
    const load = async () => {
      if (pending) return;
      pending = true;
      try {
        const result = await api.get<CityResourceAllocation>("/assessment/resource-allocation");
        if (!cancelled) { setData(result); setError(null); }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "טעינת תוכנית ההקצאה נכשלה");
      } finally {
        pending = false;
      }
    };
    const first = window.setTimeout(load, 150);
    const timer = window.setInterval(load, 30_000);
    return () => { cancelled = true; window.clearTimeout(first); window.clearInterval(timer); };
  }, [cityId, tasks, resources, incidents, reports, serviceNodes, timeline, revision]);

  const approve = async (proposal: ResourceProposal) => {
    setApproving(proposal.taskId);
    await run(() => handlingApi.assignTask(proposal.taskId, proposal.resourceId, true), `אושר שיבוץ ${proposal.resourceNameHe}`);
    refresh();
    setApproving(null);
  };

  return <Panel title="הקצאת משאבים מוצעת" action={
    <div className="flex items-center gap-2">
      {data && <span className="text-xs text-ink-3">חושב ב־<Num>{formatTime(data.asOf)}</Num></span>}
      <Button variant="quiet" onClick={refresh}>חישוב מחדש</Button>
    </div>
  }>
    {error && <p role="status" className="border-b border-line px-4 py-2 text-sm text-risk-high">{error}</p>}
    {!data && !error && <EmptyState>מחשב את ההקצאה…</EmptyState>}
    {data && <>
      {data.ranked.length ? <ol className="divide-y divide-line">
        {data.ranked.map((item) => <PlanRow key={item.incidentId} item={item} approving={approving} onApprove={approve} />)}
      </ol> : <EmptyState>אין אירועים פעילים עם דירוג מספיק להצעת הקצאה</EmptyState>}
      {data.unranked.length > 0 && <section className="border-t border-line">
        <h3 className="px-4 pt-3 text-sm font-semibold text-brown-ink">אירועים ללא מספיק מידע לדירוג</h3>
        <ul className="divide-y divide-line">
          {data.unranked.map((item) => <PlanRow key={item.incidentId} item={item} approving={approving} onApprove={approve} />)}
        </ul>
      </section>}
      {data.resourcesWithMissingData.length > 0 && <details className="border-t border-line px-4 py-3">
        <summary className="cursor-pointer text-sm font-medium text-ink">נתונים חסרים על משאבים <Num>({data.resourcesWithMissingData.length})</Num></summary>
        <ul className="mt-2 space-y-1 text-xs text-ink-2">
          {data.resourcesWithMissingData.map((r) => <li key={r.resourceId}>{r.nameHe} · {[
            r.availabilityUnknown && "זמינות לא ידועה", r.capacityUnknown && "קיבולת לא מתועדת",
          ].filter(Boolean).join(" · ")}</li>)}
        </ul>
      </details>}
      {data.resourcesOverCapacity.length > 0 && <div className="border-t border-line px-4 py-3 text-xs text-brown-ink">
        <p className="font-semibold">שיבוצים קיימים מעל הקיבולת המתועדת</p>
        {data.resourcesOverCapacity.map((r) => <p key={r.resourceId}>{r.nameHe} · <Num>{r.activeAssignments}</Num> שיבוצים בקיבולת <Num>{r.capacity}</Num></p>)}
      </div>}
    </>}
    {(role === "city_commander" || role === "admin") && resources.length > 0 && <ResourceStateEditor resources={resources} onSave={refresh} />}
  </Panel>;
}

function PlanRow({ item, approving, onApprove }: { item: IncidentResourcePlan; approving: string | null; onApprove: (proposal: ResourceProposal) => Promise<void> }) {
  return <li>
    <details>
      <summary className="cursor-pointer px-4 py-3 hover:bg-sunken">
        <span className="inline-flex w-[calc(100%-1.5rem)] flex-wrap items-baseline justify-between gap-x-4 gap-y-1 align-middle">
          <span className="text-sm font-semibold text-ink">{item.rank !== null && <Num className="me-2 text-ink-3">{item.rank}.</Num>}{item.titleHe}</span>
          <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-2">
            <span>כיסוי <Num>{numbers.format(item.coveragePercent)}%</Num></span>
            <span>טווח <Num>{numbers.format(item.range.min)}–{numbers.format(item.range.max)}</Num></span>
            {item.rank !== null && <span><Num>{item.proposals.length}</Num> הצעות · <Num>{item.shortages.length}</Num> ללא מענה</span>}
          </span>
        </span>
      </summary>
      <div className="space-y-2 border-t border-line px-4 py-3 text-xs text-ink-2">
        <Link to={`${incidentPath(item.incidentId)}?tab=tasks`} className="font-semibold underline-offset-4 hover:underline">פתיחת משימות האירוע</Link>
        {item.rank === null && <p>הצעה אוטומטית דורשת הערכת סיכון נוספת. <Num>{item.pendingKnown}</Num> דרישות משאב מתועדות ממתינות.</p>}
        {item.activeTaskCount === 0 && <p>אין משימות פעילות מתועדות.</p>}
        {item.activeTaskCount > 0 && !item.pendingKnown && !item.unknownRequirements.length && !item.confirmed.length && <p>המשימות הפעילות אינן דורשות משאב.</p>}
        {item.confirmed.map((entry) => <p key={entry.taskId} className="rounded-md bg-sunken px-2.5 py-2">
          <strong>שיבוץ בפועל</strong> · {entry.taskTitleHe} · {entry.resourceNameHe ?? "שם המשאב אינו ידוע"}
        </p>)}
        {item.proposals.map((proposal) => <div key={proposal.taskId} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line px-2.5 py-2">
          <div>
            <p><strong>מוצע</strong> · {proposal.taskTitleHe} · {proposal.resourceNameHe} ({RESOURCE_TYPE_HE[proposal.resourceType]})</p>
            <p className="text-ink-3">{proposal.reasonHe}</p>
          </div>
          <Button variant="secondary" className="h-8 text-xs" disabled={approving !== null} onClick={() => void onApprove(proposal)}>
            {approving === proposal.taskId ? "מאשר…" : "אישור שיבוץ"}
          </Button>
        </div>)}
        {item.shortages.map((entry) => <p key={entry.taskId} className="text-brown-ink">
          <strong>דרישה ללא מענה</strong> · {entry.taskTitleHe} ({entry.requiredTypes.map((type) => RESOURCE_TYPE_HE[type]).join(" או ")}) · {shortageText[entry.reason]}
        </p>)}
        {item.unknownRequirements.length > 0 && <p className="text-brown-ink">דרישת משאב חסרה במשימות {item.unknownRequirements.map((entry) => entry.taskTitleHe).join(", ")}</p>}
      </div>
    </details>
  </li>;
}

function ResourceStateEditor({ resources, onSave }: { resources: readonly Resource[]; onSave: () => void }) {
  const [resourceId, setResourceId] = useState("");
  const selected = resources.find((r) => r.id === resourceId);
  return <details className="border-t border-line px-4 py-3">
    <summary className="cursor-pointer text-sm font-medium text-ink">תיעוד זמינות וקיבולת</summary>
    <label className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-2">
      משאב קיים
      <select value={resourceId} onChange={(e) => setResourceId(e.target.value)} className="h-8 rounded-md border border-line bg-surface px-2">
        <option value="">בחירת משאב</option>
        {resources.map((r) => <option key={r.id} value={r.id}>{r.name_he}</option>)}
      </select>
    </label>
    {selected && <ResourceStateForm key={selected.id} resource={selected} onSave={onSave} />}
  </details>;
}

function ResourceStateForm({ resource, onSave }: { resource: Resource; onSave: () => void }) {
  const [availability, setAvailability] = useState(resource.available === null ? "" : resource.available ? "yes" : "no");
  const [capacity, setCapacity] = useState(resource.assignment_capacity?.toString() ?? "");
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const ok = await run(() => handlingApi.recordResourceState(resource.id, availability === "" ? null : availability === "yes",
      capacity === "" ? null : Number(capacity)), "זמינות וקיבולת עודכנו");
    if (ok) onSave();
    setBusy(false);
  };
  return <form onSubmit={submit} className="mt-2 flex flex-wrap items-end gap-2 text-xs text-ink-2">
    <label className="grid gap-1">זמינות
      <select value={availability} onChange={(e) => setAvailability(e.target.value)} className="h-8 rounded-md border border-line bg-surface px-2">
        <option value="">לא ידועה</option><option value="yes">זמין</option><option value="no">לא זמין</option>
      </select>
    </label>
    <label className="grid gap-1">מספר משימות במקביל
      <input type="number" min={0} max={2147483647} step={1} value={capacity} onChange={(e) => setCapacity(e.target.value)}
        placeholder="לא מתועד" className="h-8 w-36 rounded-md border border-line bg-surface px-2" />
    </label>
    <Button type="submit" variant="secondary" className="h-8 text-xs" disabled={busy}>שמירה</Button>
  </form>;
}

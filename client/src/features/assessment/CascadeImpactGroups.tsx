import type { ReactNode } from "react";
import {
  SERVICE_STATUS_HE, cascadeReviewPriority, groupPossibleImpacts,
  type CascadeCriterion, type CascadeServiceDetails, type ServiceNode,
} from "@ccc/shared";
import { EmptyState, formatRiskValue } from "../../app/ui.tsx";
import { formatDateTime, Num } from "../../lib/format.tsx";

const coverageLabels: Record<CascadeCriterion["coverage"], string> = {
  missing: "גרף השירותים חסר", partial: "גרף השירותים חלקי", complete: "גרף השירותים מלא",
};
const depthLabels = ["פגיעה ישירה", "תלות ישירה", "תלות עקיפה", "תלות רחוקה"];

export function cascadeServices(nodes: readonly ServiceNode[]): ReadonlyMap<string, CascadeServiceDetails> {
  return new Map(nodes.map((node) => [node.key, {
    nameHe: node.name_he, criticality: node.criticality, backupType: node.backup_type, backupMinutes: node.backup_minutes_remaining,
  }]));
}

export function CascadeImpactGroups({ cascade, services, renderDirectControls }: {
  cascade: CascadeCriterion;
  services: ReadonlyMap<string, CascadeServiceDetails>;
  renderDirectControls?: (serviceKey: string) => ReactNode;
}) {
  const nameOf = (key: string) => services.get(key)?.nameHe ?? key;
  const sources = [
    ...cascade.verified.map((source) => ({ ...source, verified: true as const })),
    ...cascade.reported.filter((source) => !cascade.recoveredSourceKeys.includes(source.serviceKey))
      .map((source) => ({ ...source, verified: false as const })),
  ];
  return <div className="space-y-2 p-4 text-xs text-ink-2">
    <p>{coverageLabels[cascade.coverage]} · {cascade.possibleServiceCount === null
      ? <>נמצאו <Num>{cascade.possible.length}</Num> השפעות אפשריות בגרף הזמין · הסך הכולל אינו ידוע</>
      : <><Num>{cascade.possibleServiceCount}</Num> שירותים עם השפעה אפשרית · עד עומק <Num>{cascade.farthestHop}</Num></>}</p>
    {cascade.missingCatalogueKeys.length > 0 && <p>שירותים חסרים בגרף · {cascade.missingCatalogueKeys.map(nameOf).join(", ")}</p>}
    {cascade.missingDependencies.length > 0 && <p>תלויות חסרות · {cascade.missingDependencies.map(({ serviceKey, dependencyKey }) => `${nameOf(serviceKey)} תלוי ב־${nameOf(dependencyKey)}`).join(", ")}</p>}
    {cascade.unknownSourceKeys.length > 0 && <p>מקורות פגיעה חסרים בגרף · {cascade.unknownSourceKeys.map(nameOf).join(", ")}</p>}
    {cascade.recoveredSourceKeys.length > 0 && <p>חזרה לתקינות אומתה עבור {cascade.recoveredSourceKeys.map(nameOf).join(", ")}</p>}
    <details open className="rounded-lg border border-line">
      <summary className="cursor-pointer p-2.5 font-semibold text-ink">עומק <Num>0</Num> · {depthLabels[0]} · <Num>{sources.length}</Num> שירותים</summary>
      {sources.length === 0 ? <p className="px-3 pb-3">חסר שירות עם פגיעה מדווחת או מאומתת שישמש נקודת מוצא.</p> :
        <ul className="divide-y divide-line border-t border-line">
          {sources.map((source) => {
            const service = services.get(source.serviceKey);
            return <li key={source.serviceKey} className="space-y-1.5 p-3">
              <p className="font-semibold text-ink">{nameOf(source.serviceKey)} · {source.verified ? "פגיעה מאומתת" : "פגיעה מדווחת"}</p>
              <p>{service?.criticality != null ? <>חיוניות <Num>{service.criticality}/5</Num></> : "חיוניות חסרה"} · עומק <Num>0</Num></p>
              <p>מסלול · {nameOf(source.serviceKey)}</p>
              {source.verified && <p>{SERVICE_STATUS_HE[source.status]} · אומת ב־<Num>{formatDateTime(source.observedAt)}</Num></p>}
              {source.reportIds.length > 0 && <p><Num>{source.reportIds.length}</Num> דיווחים משויכים</p>}
              {source.serviceKey === "power_grid" && !source.verified &&
                <p className="text-brown-ink">הדיווח משויך לרשת העירונית. היקף הפגיעה בפועל עדיין לא אומת.</p>}
              {service && (service.backupType !== null || service.backupMinutes !== null) &&
                <BackupDetails name={service.nameHe} type={service.backupType} minutes={service.backupMinutes} />}
              {renderDirectControls?.(source.serviceKey)}
            </li>;
          })}
        </ul>}
    </details>
    {groupPossibleImpacts(cascade.possible).map(({ depth, items }) => <details key={depth} open={depth === 1} className="rounded-lg border border-line">
      <summary className="cursor-pointer p-2.5 font-semibold text-ink">
        עומק <Num>{depth === 3 ? "3+" : depth}</Num> · {depthLabels[depth]} · <Num>{items.length}</Num> שירותים
      </summary>
      {items.length === 0 ? <p className="px-3 pb-3">אין תוצאות זמינות בעומק זה.</p> :
        <ul className="divide-y divide-line border-t border-line">
          {items.map((item) => {
            const priority = cascadeReviewPriority(item.criticality, item.distance);
            return <li key={item.serviceKey} className="space-y-1 p-3">
              <p className="font-semibold text-ink">{nameOf(item.serviceKey)} · השפעה אפשרית</p>
              <p>{item.criticality == null ? "חיוניות חסרה" : <>חיוניות <Num>{item.criticality}/5</Num></>} · עומק <Num>{item.distance}</Num></p>
              <p>מסלול · {item.path.map(nameOf).join(" ← ")}</p>
              <p>עדיפות לבדיקה · {priority === null ? "חסרים נתוני חיוניות או מרחק" : <Num>{formatRiskValue(priority)}/100</Num>}</p>
              {item.backupsOnPath.map((backup) => <BackupDetails key={backup.serviceKey}
                name={nameOf(backup.serviceKey)} type={backup.type} minutes={backup.documentedMinutes} />)}
            </li>;
          })}
        </ul>}
    </details>)}
    {cascade.possible.length === 0 && cascade.possibleServiceCount === 0 && <EmptyState>לא נמצאו השפעות נוספות בגרף</EmptyState>}
  </div>;
}

function BackupDetails({ name, type, minutes }: { name: string; type: string | null; minutes: number | null }) {
  return <p>גיבוי מתועד · {name}{type && ` · ${type}`}{minutes !== null && <> · <Num>{minutes}</Num> דקות</>} · זמינות לא ידועה</p>;
}

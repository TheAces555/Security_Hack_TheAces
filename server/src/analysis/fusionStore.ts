import type { Domain, Incident, Report } from "@ccc/shared";
import { db, must } from "../core/db.ts";
import type { DetectedConflict } from "./conflicts.ts";
import type { FusionDecision, FusionIncident } from "./fusion.ts";
import type { FusionPolicy } from "./fusionPolicy.ts";

export interface FusionSnapshot {
  revision: number;
  report: Report | null;
  incidents: FusionIncident[];
  peers: Report[];
}

export type FusionCommit = { outcome: "linked"; incident: Incident; created: boolean; newDomains: Domain[] }
  | { outcome: "stale" | "already_linked" | "missing" };

export interface FusionWrite {
  cityId: string;
  reportId: string;
  revision: number;
  decision: FusionDecision;
  conflicts: DetectedConflict[];
  at: Date;
}

export interface FusionStore {
  snapshot(cityId: string, reportId: string, policy: FusionPolicy): Promise<FusionSnapshot>;
  commit(input: FusionWrite): Promise<FusionCommit>;
}

export const fusionStore: FusionStore = {
  async snapshot(cityId, reportId, policy) {
    return must(await db().rpc("get_report_fusion_snapshot", {
      p_city: cityId,
      p_report: reportId,
      p_start_minutes: policy.maxStartMinutes,
      p_receipt_minutes: policy.receiptWindowMinutes,
    }), "report fusion: read snapshot") as FusionSnapshot;
  },
  async commit(input) {
    return must(await db().rpc("commit_report_fusion", {
      p_city: input.cityId,
      p_report: input.reportId,
      p_revision: input.revision,
      p_target: input.decision.incidentId,
      p_reasons: input.decision.reasons,
      p_conflicts: input.conflicts.map((c) => ({ peer_id: c.peerId, claim_key: c.claimKey, description_he: c.descriptionHe })),
      // The deployed RPC still accepts this field. Live risk is evaluated by MCDM.
      p_new_risk: null,
      p_ts: input.at.toISOString(),
    }), "report fusion: commit") as FusionCommit;
  },
};

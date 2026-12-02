import { createHash } from "node:crypto";
import type { CascadeServiceDetails } from "@ccc/shared";
import type { CascadeNode } from "../analysis/cascade.ts";
import type { DynamicExercise } from "./dynamicExercise.ts";
import { EXERCISE_CATALOG_ID } from "./dynamicExercise.ts";

export const ASSESSMENT_DEMO_MODEL_ID = "d70c973a-fc56-4e5a-b149-b76a3bf387db";

export const ASSESSMENT_DEMO_SERVICE_NAMES: Record<string, string> = {
  exercise_power: "אספקת חשמל בהדגמה",
  exercise_hub: "מרכז תפעול בהדגמה",
  exercise_water: "אספקת מים בהדגמה",
  exercise_comms: "שירות תקשורת בהדגמה",
};

export function demoServiceDetails(nodes: readonly CascadeNode[]): Record<string, CascadeServiceDetails> {
  return Object.fromEntries(nodes.map((node) => [node.key, {
    nameHe: ASSESSMENT_DEMO_SERVICE_NAMES[node.key] ?? node.key, criticality: node.criticality,
    backupType: node.backup_type, backupMinutes: node.backup_minutes_remaining,
  }]));
}

/** A reserved storage ID makes concurrent initialisation idempotent. Only the fixed model ID goes to AI. */
export function assessmentDemoId(cityId: string): string {
  const bytes = createHash("sha256").update("ccc:assessment-demo:v1:").update(cityId).digest().subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x80;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

const seedReports = ["power-down", "power-followup", "water-pressure", "transport-unknown"] as const;

export function assessmentDemoSeed(cityId: string): DynamicExercise {
  return {
    id: assessmentDemoId(cityId), catalog_id: EXERCISE_CATALOG_ID, revision: seedReports.length,
    operations: seedReports.map((key, index) => ({
      id: `b10e8fac-180a-4610-9a5e-${String(index + 1).padStart(12, "0")}`, kind: "report", key,
    })),
  };
}

import { createHash } from "node:crypto";
import type { ReportReceipt } from "@ccc/shared";
import { db, must } from "../core/db.ts";
import { HttpError } from "../core/errors.ts";

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, item]) => [key, canonical(item)]));
  }
  return value;
}

export function submissionDigest(payload: { affectedAssetKeys?: string[] }) {
  const facts = { ...payload, affectedAssetKeys: [...new Set(payload.affectedAssetKeys ?? [])].sort() };
  return createHash("sha256").update(JSON.stringify(canonical(facts))).digest("hex");
}

export async function registerReport(cityId: string, source: string, externalId: string | undefined, digest: string | null,
  fields: Record<string, unknown>): Promise<ReportReceipt> {
  const inserted = await db().from("reports").insert({ ...fields, city_id: cityId, fusion_source: source,
    external_report_id: externalId ?? null, submission_digest: digest }).select("id").single<{ id: string }>();
  if (inserted.error?.code === "23505" && externalId) {
    const previous = must(await db().from("reports").select("id, submission_digest")
      .eq("city_id", cityId).eq("fusion_source", source).eq("external_report_id", externalId)
      .maybeSingle<{ id: string; submission_digest: string }>(), "ingestReport: load previous submission");
    if (previous) {
      if (previous.submission_digest !== digest) throw new HttpError(409, "REPORT_ID_REUSED", "Report identifier already belongs to another payload");
      return { reportId: previous.id, isDuplicate: true };
    }
  }
  const report = must(inserted, "ingestReport: insert");
  return { reportId: report!.id, isDuplicate: false };
}

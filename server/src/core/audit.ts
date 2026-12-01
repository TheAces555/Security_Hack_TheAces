import type { ActorType } from "@ccc/shared";
import { db } from "./db.ts";

export interface AuditEntry {
  actorType: ActorType;
  actorId?: string | null;
  action: string;
  cityCode?: string | null;
  cityId?: string | null;
  ip?: string | null;
  success: boolean;
  details?: Record<string, unknown>;
}

/**
 * Appends to audit_log. Never throws: a failing audit write is logged and must not break the request.
 * Do not put secrets (keys, tokens, passwords) in details.
 */
export async function audit(entry: AuditEntry): Promise<void> {
  const { error } = await db()
    .from("audit_log")
    .insert({
      actor_type: entry.actorType,
      actor_id: entry.actorId ?? null,
      action: entry.action,
      city_code: entry.cityCode ?? null,
      city_id: entry.cityId ?? null,
      ip: entry.ip ?? null,
      success: entry.success,
      details: entry.details ?? {},
    });
  if (error) console.error("[audit] write failed:", error.message, entry.action);
}

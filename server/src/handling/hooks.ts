/**
 * Playbook hooks. OWNER: Team B. Called by Team C's pipeline (analysis/pipeline.ts).
 * Foundation ships no-ops; Team B fills them in (e.g. create playbook tasks via createTask).
 */
import type { Domain, Incident } from "@ccc/shared";

export async function onIncidentCreated(_cityId: string, _incident: Incident): Promise<void> {}

export async function onIncidentDomainsChanged(_cityId: string, _incident: Incident, _newDomains: Domain[]): Promise<void> {}

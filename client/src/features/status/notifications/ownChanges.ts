/**
 * Changes this browser made itself. Their confirmation toast is enough, so the live banner skips them.
 * Call expectOwnChange() right before the API call that changes an incident.
 */
const OWN_CHANGE_WINDOW_MS = 15_000;
const own = new Map<string, number>();

export function expectOwnChange(incidentId: string) {
  own.set(incidentId, Date.now() + OWN_CHANGE_WINDOW_MS);
}

export function isOwnChange(incidentId: string) {
  const until = own.get(incidentId);
  if (until === undefined) return false;
  if (until < Date.now()) {
    own.delete(incidentId);
    return false;
  }
  return true;
}

import { must } from "../core/db.ts";
import { HttpError, notFound } from "../core/errors.ts";

const conflictMessages: Record<string, string> = {
  RESOURCE_REQUIREMENT_UNKNOWN: "חסרה דרישת משאב מתועדת למשימה",
  RESOURCE_NOT_COMPATIBLE: "סוג המשאב אינו תואם לדרישה המתועדת למשימה",
  RESOURCE_AVAILABILITY_UNKNOWN: "זמינות המשאב אינה ידועה",
  RESOURCE_UNAVAILABLE: "המשאב אינו זמין כעת",
  RESOURCE_CAPACITY_UNKNOWN: "קיבולת המשאב אינה מתועדת",
  RESOURCE_AT_CAPACITY: "כל מקומות השיבוץ של המשאב תפוסים",
  INCIDENT_CLOSED: "אי אפשר לאשר שיבוץ חדש לאירוע סגור",
  TASK_COMPLETED: "המשימה הושלמה ולכן אינה פתוחה לשיבוץ",
  PROPOSAL_STALE: "ההצעה השתנתה. חשבו את ההקצאה מחדש",
};

export const staleProposal = () => new HttpError(409, "PROPOSAL_STALE", conflictMessages.PROPOSAL_STALE!);

export function acceptAllocationWrite<T>(result: { data: T; error: { code?: string; message: string } | null }, context: string): T {
  const error = result.error;
  if (error?.code === "40001" || error?.code === "40P01") throw staleProposal();
  if (error?.code === "42501") throw new HttpError(403, "FORBIDDEN", "אין הרשאה לבצע את הפעולה בעיר הזו");
  if (error?.code === "P0002") throw notFound("המשימה, האירוע או המשאב לא נמצאו בעיר הזו");
  if (error?.code === "P0001" && Object.hasOwn(conflictMessages, error.message)) {
    throw new HttpError(409, error.message, conflictMessages[error.message]!);
  }
  return must(result, context);
}

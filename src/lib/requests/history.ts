import { daysBetween } from "@/lib/chat/dates";
import type { RequestStatus } from "./status";
import type { ServiceId } from "@/lib/services/registry";

/** One of the patient's own requests, as their history lists it. */
export interface PatientRequest {
  readonly id: string;
  readonly reference: string;
  readonly serviceId: ServiceId;
  readonly status: RequestStatus;
  readonly submittedAt: string;
  readonly updatedAt: string;
}

export interface RequestGroup {
  readonly label: "Today" | "This week" | "Earlier";
  readonly requests: readonly PatientRequest[];
}

/** Status in the patient's words; the dashboard has its own staff wording. */
export const PATIENT_STATUS_LABEL: Readonly<Record<RequestStatus, string>> = {
  SUBMITTED: "Sent",
  NEEDS_INFO: "Pharmacy needs more from you",
  IN_PROGRESS: "In progress",
  READY: "Ready",
  COMPLETED: "Completed",
  REJECTED: "Not possible",
  CANCELLED: "Cancelled",
};

/** Newest first, grouped Today / This week / Earlier; empty groups are dropped. */
export function groupRequestsByDate(
  requests: readonly PatientRequest[],
  now: number | Date = Date.now(),
): RequestGroup[] {
  const sorted = [...requests].sort((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt));
  const groups: Record<RequestGroup["label"], PatientRequest[]> = { Today: [], "This week": [], Earlier: [] };
  for (const request of sorted) {
    const days = daysBetween(Date.parse(request.submittedAt), now);
    groups[days <= 0 ? "Today" : days < 7 ? "This week" : "Earlier"].push(request);
  }
  return (["Today", "This week", "Earlier"] as const)
    .filter((label) => groups[label].length > 0)
    .map((label) => ({ label, requests: groups[label] }));
}

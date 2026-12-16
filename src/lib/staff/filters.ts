import { isOpen, isOverdue, isWaitingOnPharmacy, type ServiceRequestSummary } from "@/lib/requests/status";

/**
 * How the queue is sliced. Pure, so it can be unit tested and used from both
 * server and client code — the data loading that needs a database lives in
 * queue.ts.
 */
export type QueueFilter =
  | "open"
  | "new"
  | "in_progress"
  | "unassigned"
  | "mine"
  | "waiting_on_patient"
  | "all";

const ALL_FILTERS: readonly { id: QueueFilter; label: string }[] = [
  { id: "open", label: "Open" },
  { id: "new", label: "New" },
  { id: "in_progress", label: "In progress" },
  { id: "unassigned", label: "Unassigned" },
  { id: "mine", label: "Mine" },
  { id: "waiting_on_patient", label: "Waiting on patient" },
  { id: "all", label: "Everything" },
];

/**
 * A one-pharmacist pharmacy has nothing to divide up: every request is yours,
 * so "Unassigned" and "Mine" are noise. They appear the moment a second
 * person joins.
 */
export function queueFilters(soloPharmacist: boolean) {
  return ALL_FILTERS.filter((filter) =>
    soloPharmacist
      ? filter.id !== "unassigned" && filter.id !== "mine"
      : filter.id !== "new" && filter.id !== "in_progress",
  );
}

export function isQueueFilter(value: string | undefined): value is QueueFilter {
  return ALL_FILTERS.some((filter) => filter.id === value);
}

export interface QueueCounts {
  readonly open: number;
  readonly newRequests: number;
  readonly inProgress: number;
  readonly unassigned: number;
  readonly mine: number;
  readonly waitingOnPatient: number;
  readonly overdue: number;
}

export function applyFilter(
  requests: readonly ServiceRequestSummary[],
  filter: QueueFilter,
  viewerId: string,
): ServiceRequestSummary[] {
  switch (filter) {
    case "open":
      return requests.filter((request) => isOpen(request.status));
    case "new":
      return requests.filter((request) => request.status === "SUBMITTED");
    case "in_progress":
      return requests.filter(
        (request) => request.status === "IN_PROGRESS" || request.status === "READY",
      );
    case "unassigned":
      return requests.filter((request) => isOpen(request.status) && request.assigneeId === null);
    case "mine":
      return requests.filter(
        (request) => isOpen(request.status) && request.assigneeId === viewerId,
      );
    case "waiting_on_patient":
      return requests.filter((request) => request.status === "NEEDS_INFO");
    case "all":
      return [...requests];
  }
}

export function countQueue(
  requests: readonly ServiceRequestSummary[],
  viewerId: string,
  now: Date = new Date(),
): QueueCounts {
  return {
    open: requests.filter((r) => isOpen(r.status)).length,
    newRequests: requests.filter((r) => r.status === "SUBMITTED").length,
    inProgress: requests.filter((r) => r.status === "IN_PROGRESS" || r.status === "READY").length,
    unassigned: requests.filter((r) => isOpen(r.status) && r.assigneeId === null).length,
    mine: requests.filter((r) => isOpen(r.status) && r.assigneeId === viewerId).length,
    waitingOnPatient: requests.filter((r) => r.status === "NEEDS_INFO").length,
    overdue: requests.filter((r) => isWaitingOnPharmacy(r.status) && isOverdue(r, now)).length,
  };
}

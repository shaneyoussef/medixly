import type { ServiceId } from "@/lib/services/registry";

/**
 * The single state machine every service request moves through.
 *
 * Individual services add their own detail, but the lifecycle — and who is
 * allowed to move it — is defined once here so no service can invent a
 * transition. The server rejects anything not listed below; the dashboard's
 * buttons are generated from the same table, so what a pharmacist sees and
 * what the server permits can never drift apart.
 */
export const REQUEST_STATUSES = [
  "SUBMITTED",
  "NEEDS_INFO",
  "IN_PROGRESS",
  "READY",
  "COMPLETED",
  "REJECTED",
  "CANCELLED",
] as const;

export type RequestStatus = (typeof REQUEST_STATUSES)[number];

/** Who is asking for the change. Never taken from the client. */
export type Actor = "patient" | "staff";

export interface TransitionDefinition {
  readonly to: RequestStatus;
  readonly by: Actor;
  /** Wording on the pharmacist's button, or on the patient's. */
  readonly label: string;
  /** Requires the actor to say why, and that reason is shown to the patient. */
  readonly requiresNote: boolean;
}

const TRANSITIONS: Readonly<Record<RequestStatus, readonly TransitionDefinition[]>> = {
  SUBMITTED: [
    { to: "IN_PROGRESS", by: "staff", label: "Start working on it", requiresNote: false },
    { to: "NEEDS_INFO", by: "staff", label: "Ask the patient for more", requiresNote: true },
    { to: "REJECTED", by: "staff", label: "Cannot do this", requiresNote: true },
    { to: "CANCELLED", by: "patient", label: "Cancel my request", requiresNote: false },
  ],
  NEEDS_INFO: [
    { to: "IN_PROGRESS", by: "staff", label: "Start working on it", requiresNote: false },
    { to: "REJECTED", by: "staff", label: "Cannot do this", requiresNote: true },
    // The patient answering puts the request back in the queue.
    { to: "SUBMITTED", by: "patient", label: "Send my answer", requiresNote: false },
    { to: "CANCELLED", by: "patient", label: "Cancel my request", requiresNote: false },
  ],
  IN_PROGRESS: [
    { to: "READY", by: "staff", label: "Ready for the patient", requiresNote: false },
    { to: "NEEDS_INFO", by: "staff", label: "Ask the patient for more", requiresNote: true },
    { to: "REJECTED", by: "staff", label: "Cannot do this", requiresNote: true },
    // No patient cancellation here: pharmacy work has started. Whether the
    // patient may still cancel, and up to what point, is an open decision
    // (DECISIONS D-12) — until it is settled they must ask staff.
  ],
  READY: [
    { to: "COMPLETED", by: "staff", label: "Picked up or delivered", requiresNote: false },
    { to: "IN_PROGRESS", by: "staff", label: "Back to in progress", requiresNote: true },
  ],
  // Terminal. A completed physical action cannot be undone by a UI switch.
  COMPLETED: [],
  REJECTED: [],
  CANCELLED: [],
};

export function transitionsFor(status: RequestStatus, actor: Actor): readonly TransitionDefinition[] {
  return TRANSITIONS[status].filter((transition) => transition.by === actor);
}

export function canTransition(from: RequestStatus, to: RequestStatus, actor: Actor): boolean {
  return TRANSITIONS[from].some(
    (transition) => transition.to === to && transition.by === actor,
  );
}

export function transitionRequiresNote(from: RequestStatus, to: RequestStatus, actor: Actor): boolean {
  return TRANSITIONS[from].some(
    (t) => t.to === to && t.by === actor && t.requiresNote,
  );
}

export function isTerminal(status: RequestStatus): boolean {
  return TRANSITIONS[status].length === 0;
}

/** Still the pharmacy's problem: shows in the queue and counts as open. */
export function isOpen(status: RequestStatus): boolean {
  return status === "SUBMITTED" || status === "NEEDS_INFO" || status === "IN_PROGRESS" || status === "READY";
}

/** Waiting on the pharmacy rather than on the patient. */
export function isWaitingOnPharmacy(status: RequestStatus): boolean {
  return status === "SUBMITTED" || status === "IN_PROGRESS" || status === "READY";
}

export interface StatusPresentation {
  readonly label: string;
  /** Semantic tone, kept separate from the brand accent. */
  readonly tone: "waiting" | "active" | "patient" | "done" | "stopped";
}

export const STATUS_PRESENTATION: Readonly<Record<RequestStatus, StatusPresentation>> = {
  SUBMITTED: { label: "New", tone: "waiting" },
  NEEDS_INFO: { label: "Waiting on patient", tone: "patient" },
  IN_PROGRESS: { label: "In progress", tone: "active" },
  READY: { label: "Ready", tone: "done" },
  COMPLETED: { label: "Completed", tone: "done" },
  REJECTED: { label: "Not possible", tone: "stopped" },
  CANCELLED: { label: "Cancelled by patient", tone: "stopped" },
};

export interface ServiceRequestSummary {
  readonly id: string;
  readonly reference: string;
  readonly serviceId: ServiceId;
  readonly status: RequestStatus;
  readonly patientName: string;
  readonly patientId: string;
  readonly submittedAt: string;
  readonly updatedAt: string;
  readonly assigneeId: string | null;
  readonly assigneeName: string | null;
  readonly summary: string;
}

/**
 * How long a request may sit before the pharmacy is late on it. Only counts
 * while the pharmacy holds it: a request waiting on the patient is not
 * overdue.
 */
export const OVERDUE_AFTER_HOURS = 4;

export function isOverdue(
  request: Pick<ServiceRequestSummary, "status" | "submittedAt">,
  now: Date = new Date(),
): boolean {
  if (!isWaitingOnPharmacy(request.status)) return false;
  const submitted = new Date(request.submittedAt).getTime();
  if (Number.isNaN(submitted)) return false;
  return now.getTime() - submitted > OVERDUE_AFTER_HOURS * 60 * 60 * 1000;
}

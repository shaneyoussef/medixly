import type { RequestStatus, ServiceRequestSummary } from "@/lib/requests/status";
import type { ServiceId } from "@/lib/services/registry";

/**
 * SYNTHETIC DEVELOPMENT DATA ONLY.
 *
 * Invented patients and invented requests, used to demonstrate the dashboard
 * before Supabase is connected. This module is only ever reached when no
 * Supabase project is configured, so it cannot appear in production. Nothing
 * here is a real person.
 */
export interface SyntheticStaffMember {
  readonly id: string;
  readonly displayName: string;
  readonly role: "pharmacist" | "technician" | "config_admin";
  readonly initials: string;
}

/**
 * One pharmacist, which is how Old Park Pharmacy actually runs today. The
 * database still models a team, so a second pharmacist can be added later
 * without reshaping anything — the dashboard simply starts showing the
 * assignment controls once there is more than one.
 */
export const SYNTHETIC_STAFF: readonly SyntheticStaffMember[] = [
  { id: "staff_demo_1", displayName: "Sara Demo", role: "pharmacist", initials: "SD" },
];

interface Seed {
  reference: string;
  serviceId: ServiceId;
  status: RequestStatus;
  patientName: string;
  patientId: string;
  hoursAgo: number;
  assigneeId: string | null;
  summary: string;
}

const SEEDS: readonly Seed[] = [
  {
    reference: "R-1042",
    serviceId: "REFILL",
    status: "SUBMITTED",
    patientName: "Ada Demo",
    patientId: "patient_demo_1",
    hoursAgo: 7,
    assigneeId: null,
    summary: "2 medications · pickup",
  },
  {
    reference: "R-1041",
    serviceId: "NEW_PRESCRIPTION",
    status: "SUBMITTED",
    patientName: "Ben Demo",
    patientId: "patient_demo_2",
    hoursAgo: 2,
    assigneeId: null,
    summary: "1 photo · delivery",
  },
  {
    reference: "R-1039",
    serviceId: "REFILL",
    status: "IN_PROGRESS",
    patientName: "Chi Demo",
    patientId: "patient_demo_3",
    hoursAgo: 5,
    assigneeId: "staff_demo_1",
    summary: "3 medications · delivery",
  },
  {
    reference: "R-1036",
    serviceId: "TRANSFER",
    status: "NEEDS_INFO",
    patientName: "Dev Demo",
    patientId: "patient_demo_4",
    hoursAgo: 26,
    assigneeId: "staff_demo_1",
    summary: "Waiting on previous pharmacy phone number",
  },
  {
    reference: "R-1034",
    serviceId: "REFILL",
    status: "READY",
    patientName: "Eve Demo",
    patientId: "patient_demo_5",
    hoursAgo: 3,
    assigneeId: "staff_demo_1",
    summary: "1 medication · pickup",
  },
  {
    reference: "R-1030",
    serviceId: "MINOR_AILMENT",
    status: "COMPLETED",
    patientName: "Fay Demo",
    patientId: "patient_demo_6",
    hoursAgo: 52,
    assigneeId: "staff_demo_1",
    summary: "Assessment reviewed",
  },
];

function staffName(id: string | null): string | null {
  if (!id) return null;
  return SYNTHETIC_STAFF.find((member) => member.id === id)?.displayName ?? null;
}

/** Built relative to now so the queue always shows a believable spread of ages. */
export function syntheticRequests(now: Date = new Date()): ServiceRequestSummary[] {
  return SEEDS.map((seed, index) => {
    const submitted = new Date(now.getTime() - seed.hoursAgo * 3600_000);
    return {
      id: `demo_${index + 1}`,
      reference: seed.reference,
      serviceId: seed.serviceId,
      status: seed.status,
      patientName: seed.patientName,
      patientId: seed.patientId,
      submittedAt: submitted.toISOString(),
      updatedAt: submitted.toISOString(),
      assigneeId: seed.assigneeId,
      assigneeName: staffName(seed.assigneeId),
      summary: seed.summary,
    };
  });
}

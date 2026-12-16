import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { RequestStatus, ServiceRequestSummary } from "@/lib/requests/status";
import { isServiceId } from "@/lib/services/registry";
import { SYNTHETIC_STAFF, syntheticRequests } from "./fixtures";

export * from "./filters";
import type { StaffMember } from "./access";

interface RequestRow {
  id: string;
  reference: string;
  service_id: string;
  status: string;
  patient_id: string;
  submitted_at: string;
  updated_at: string;
  assignee_id: string | null;
}

function toSummary(row: RequestRow, names: Map<string, string>): ServiceRequestSummary {
  return {
    id: row.id,
    reference: row.reference,
    serviceId: isServiceId(row.service_id) ? row.service_id : "ASK_PHARMACIST",
    status: row.status as RequestStatus,
    patientId: row.patient_id,
    patientName: names.get(row.patient_id) ?? "Patient",
    submittedAt: row.submitted_at,
    updatedAt: row.updated_at,
    assigneeId: row.assignee_id,
    assigneeName: row.assignee_id ? (names.get(row.assignee_id) ?? "Assigned") : null,
    summary: "",
  };
}

/**
 * The queue for one pharmacy.
 *
 * Reads go through the signed-in staff member's own client, so Row Level
 * Security decides what comes back — the organisation filter below is a
 * narrowing convenience, never the thing keeping other pharmacies out.
 *
 * With no Supabase configured there is nothing to read, so the labelled
 * synthetic queue stands in. That branch cannot be reached in production.
 */
export async function loadQueue(member: StaffMember): Promise<ServiceRequestSummary[]> {
  if (!isSupabaseConfigured() || member.isDemo) return syntheticRequests();

  const supabase = await createSupabaseServerClient();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("service_request")
    .select("id, reference, service_id, status, patient_id, submitted_at, updated_at, assignee_id")
    .eq("organization_id", member.organizationId)
    .order("submitted_at", { ascending: true })
    .limit(200);

  if (error || !data) return [];

  const rows = data as RequestRow[];
  const ids = Array.from(
    new Set(rows.flatMap((row) => [row.patient_id, row.assignee_id].filter(Boolean) as string[])),
  );

  const names = new Map<string, string>();
  if (ids.length > 0) {
    const { data: people } = await supabase
      .from("patient_profile")
      .select("id, full_name")
      .in("id", ids);
    for (const person of people ?? []) {
      const record = person as { id: string; full_name: string | null };
      if (record.full_name) names.set(record.id, record.full_name);
    }
  }

  return rows.map((row) => toSummary(row, names));
}

/**
 * How many people can actually work the queue. One means the dashboard drops
 * every assignment control; the database keeps modelling a team regardless.
 */
export async function countClinicalStaff(member: StaffMember): Promise<number> {
  if (!isSupabaseConfigured() || member.isDemo) {
    return SYNTHETIC_STAFF.filter((s) => s.role !== "config_admin").length;
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) return 1;

  const { count, error } = await supabase
    .from("staff_membership")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", member.organizationId)
    .eq("is_active", true)
    .in("role", ["pharmacist", "technician"]);

  // A membership row is only visible to its owner, so a solo pharmacist counts
  // themselves and anything unreadable is treated as "just me".
  return error || count === null ? 1 : Math.max(1, count);
}

export interface RequestEventEntry {
  readonly id: string;
  readonly fromStatus: RequestStatus | null;
  readonly toStatus: RequestStatus;
  readonly actorKind: "patient" | "staff" | "system";
  readonly actorName: string | null;
  readonly note: string | null;
  /** The note went to the patient's chat as a sealed message (its words are not here). */
  readonly noteSent: boolean;
  readonly occurredAt: string;
}

/** The patient's sealed details, which only the pharmacy's device can open. */
export interface SealedRequestDetails {
  readonly envelope: string;
  readonly senderPublicKey: string;
  readonly idempotencyKey: string;
}

export interface RequestDetail {
  readonly request: ServiceRequestSummary;
  readonly events: readonly RequestEventEntry[];
  readonly sealed: SealedRequestDetails | null;
}

function syntheticDetail(id: string): RequestDetail | null {
  const request = syntheticRequests().find((candidate) => candidate.id === id);
  if (!request) return null;

  // A believable history for the status the demo request is sitting in.
  const events: RequestEventEntry[] = [
    {
      id: `${id}-1`,
      fromStatus: null,
      toStatus: "SUBMITTED",
      actorKind: "patient",
      actorName: request.patientName,
      note: null,
      noteSent: false,
      occurredAt: request.submittedAt,
    },
  ];

  const later = (minutes: number) =>
    new Date(new Date(request.submittedAt).getTime() + minutes * 60_000).toISOString();

  if (request.status === "IN_PROGRESS" || request.status === "READY" || request.status === "COMPLETED") {
    events.push({
      id: `${id}-2`,
      fromStatus: "SUBMITTED",
      toStatus: "IN_PROGRESS",
      actorKind: "staff",
      actorName: request.assigneeName,
      note: null,
      noteSent: false,
      occurredAt: later(35),
    });
  }
  if (request.status === "READY" || request.status === "COMPLETED") {
    events.push({
      id: `${id}-3`,
      fromStatus: "IN_PROGRESS",
      toStatus: "READY",
      actorKind: "staff",
      actorName: request.assigneeName,
      note: null,
      noteSent: false,
      occurredAt: later(70),
    });
  }
  if (request.status === "COMPLETED") {
    events.push({
      id: `${id}-4`,
      fromStatus: "READY",
      toStatus: "COMPLETED",
      actorKind: "staff",
      actorName: request.assigneeName,
      note: null,
      noteSent: false,
      occurredAt: later(240),
    });
  }
  if (request.status === "NEEDS_INFO") {
    events.push({
      id: `${id}-2`,
      fromStatus: "SUBMITTED",
      toStatus: "NEEDS_INFO",
      actorKind: "staff",
      actorName: request.assigneeName,
      note: null,
      noteSent: true,
      occurredAt: later(45),
    });
  }

  // Demo requests were never sealed by a patient, so there is nothing to open.
  return { request, events, sealed: null };
}

export async function loadRequestDetail(
  member: StaffMember,
  id: string,
): Promise<RequestDetail | null> {
  if (!isSupabaseConfigured() || member.isDemo) return syntheticDetail(id);

  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("service_request")
    .select(
      "id, reference, service_id, status, patient_id, submitted_at, updated_at, assignee_id, sealed_details, sender_public_key, idempotency_key",
    )
    .eq("id", id)
    .maybeSingle();

  // Row Level Security already hides other pharmacies' requests, so "no row"
  // and "not allowed" arrive here as the same thing, which is what we want.
  if (error || !data) return null;

  const row = data as RequestRow & {
    sealed_details: string | null;
    sender_public_key: string | null;
    idempotency_key: string;
  };
  const sealed =
    row.sealed_details && row.sender_public_key
      ? { envelope: row.sealed_details, senderPublicKey: row.sender_public_key, idempotencyKey: row.idempotency_key }
      : null;

  const names = new Map<string, string>();
  const { data: people } = await supabase
    .from("patient_profile")
    .select("id, full_name")
    .in("id", [row.patient_id, row.assignee_id].filter(Boolean) as string[]);
  for (const person of people ?? []) {
    const record = person as { id: string; full_name: string | null };
    if (record.full_name) names.set(record.id, record.full_name);
  }

  const { data: history } = await supabase
    .from("request_event")
    .select("id, from_status, to_status, actor_kind, actor_user_id, note, note_message_id, occurred_at")
    .eq("request_id", id)
    .order("occurred_at", { ascending: true });

  const events: RequestEventEntry[] = (history ?? []).map((entry) => {
    const record = entry as {
      id: number;
      from_status: string | null;
      to_status: string;
      actor_kind: "patient" | "staff" | "system";
      actor_user_id: string | null;
      note: string | null;
      note_message_id: string | null;
      occurred_at: string;
    };
    return {
      id: String(record.id),
      fromStatus: (record.from_status as RequestStatus | null) ?? null,
      toStatus: record.to_status as RequestStatus,
      actorKind: record.actor_kind,
      actorName: record.actor_user_id ? (names.get(record.actor_user_id) ?? null) : null,
      note: record.note,
      noteSent: record.note_message_id !== null,
      occurredAt: record.occurred_at,
    };
  });

  return { request: toSummary(row, names), events, sealed };
}

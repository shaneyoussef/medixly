import type { SupabaseClient } from "@supabase/supabase-js";
import { REQUEST_STATUSES } from "./status";
import type { PatientRequest } from "./history";
import { isServiceId } from "@/lib/services/registry";

function isRequestStatus(value: string): boolean {
  return (REQUEST_STATUSES as readonly string[]).includes(value);
}

interface Row {
  id: string;
  reference: string;
  service_id: string;
  status: string;
  submitted_at: string;
  updated_at: string;
}

/**
 * The patient's own requests. Row Level Security returns only the caller's
 * rows, so this works with either the browser or the server client.
 */
export async function loadMyRequests(client: SupabaseClient): Promise<PatientRequest[]> {
  const { data, error } = await client
    .from("service_request")
    .select("id, reference, service_id, status, submitted_at, updated_at")
    .order("submitted_at", { ascending: false })
    .limit(100);
  if (error || !Array.isArray(data)) return [];
  return (data as Row[])
    .filter((row) => isServiceId(row.service_id) && isRequestStatus(row.status))
    .map((row) => ({
      id: row.id,
      reference: row.reference,
      serviceId: row.service_id as PatientRequest["serviceId"],
      status: row.status as PatientRequest["status"],
      submittedAt: row.submitted_at,
      updatedAt: row.updated_at,
    }));
}

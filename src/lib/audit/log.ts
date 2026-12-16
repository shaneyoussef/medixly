import "server-only";

import { createSupabaseServiceClient } from "@/lib/supabase/admin";

export type AuditActorRole = "anonymous" | "guest" | "patient" | "staff" | "system";

export interface AuditEventInput {
  /** Null for events before an identity exists (a code request, a bad code). */
  readonly actorUserId?: string | null;
  readonly actorRole: AuditActorRole;
  /** Namespaced, e.g. "auth.sign_in_completed". */
  readonly action: string;
  readonly subjectTable: string;
  readonly subjectId?: string | null;
  /** Pointers and outcomes only — never patient detail. */
  readonly detail?: Readonly<Record<string, unknown>>;
}

/**
 * Appends one row to the audit trail.
 *
 * Best-effort by design: a patient must never be told sign-in failed because
 * telemetry did, so failures go to the server console and are swallowed. The
 * fail-safe layer is the database itself — identity changes are recorded by
 * trigger (migration 0005) and cannot be skipped by application code.
 */
export async function writeAuditEvent(input: AuditEventInput): Promise<void> {
  try {
    const supabase = createSupabaseServiceClient();
    if (!supabase) return;

    let organizationId: string | null = null;
    if (input.actorUserId) {
      const { data } = await supabase
        .from("patient_profile")
        .select("organization_id")
        .eq("id", input.actorUserId)
        .maybeSingle();
      organizationId = (data?.organization_id as string | undefined) ?? null;
    }

    const { error } = await supabase.from("audit_event").insert({
      organization_id: organizationId,
      actor_user_id: input.actorUserId ?? null,
      actor_role: input.actorRole,
      action: input.action,
      subject_table: input.subjectTable,
      subject_id: input.subjectId ?? null,
      detail: input.detail ?? {},
    });
    if (error) console.error("[audit] event write failed:", error.message);
  } catch (cause) {
    console.error("[audit] event write failed:", cause);
  }
}

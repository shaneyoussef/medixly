import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { requireClinicalStaff, requireStaff } from "./access";

/** The pharmacy's retention policy. Defaults apply until a pharmacist sets one. */
export interface RetentionPolicy {
  readonly chatDays: number;
  readonly closedRequestDays: number;
  readonly emptyGuestDays: number;
  readonly isDefault: boolean;
}

export interface RecordsHold {
  readonly id: string;
  readonly reason: string;
  readonly placedAt: string;
}

export const DEFAULT_RETENTION: RetentionPolicy = {
  chatDays: 365,
  closedRequestDays: 365,
  emptyGuestDays: 30,
  isDefault: true,
};

export async function loadRetentionPolicy(): Promise<RetentionPolicy> {
  const member = await requireStaff();
  if (!isSupabaseConfigured() || member.isDemo) return DEFAULT_RETENTION;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return DEFAULT_RETENTION;
  const { data } = await supabase
    .from("retention_policy")
    .select("chat_days, closed_request_days, empty_guest_days")
    .eq("organization_id", member.organizationId)
    .maybeSingle();
  if (!data) return DEFAULT_RETENTION;
  return {
    chatDays: data.chat_days as number,
    closedRequestDays: data.closed_request_days as number,
    emptyGuestDays: data.empty_guest_days as number,
    isDefault: false,
  };
}

export async function loadActiveHold(patientId: string): Promise<RecordsHold | null> {
  const member = await requireClinicalStaff();
  if (!isSupabaseConfigured() || member.isDemo) return null;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  const { data } = await supabase
    .from("records_hold")
    .select("id, reason, placed_at")
    .eq("patient_id", patientId)
    .is("released_at", null)
    .order("placed_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ? { id: data.id as string, reason: data.reason as string, placedAt: data.placed_at as string } : null;
}


"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { requireClinicalStaff, requireStaff } from "./access";

export interface RetentionActionState {
  readonly error?: string;
  readonly notice?: string;
}

const DEMO_REFUSAL = "This is the demo dashboard, so nothing was changed.";

function days(formData: FormData, name: string, min: number, max: number): number | null {
  const value = Number(formData.get(name));
  return Number.isInteger(value) && value >= min && value <= max ? value : null;
}

export async function saveRetentionPolicyAction(
  _previous: RetentionActionState | undefined,
  formData: FormData,
): Promise<RetentionActionState> {
  const member = await requireStaff();
  if (member.role !== "pharmacist") return { error: "Only a pharmacist can change the retention policy." };

  const chat = days(formData, "chatDays", 30, 3650);
  const requests = days(formData, "closedRequestDays", 30, 3650);
  const guests = days(formData, "emptyGuestDays", 7, 365);
  if (chat === null || requests === null || guests === null) {
    return { error: "Use whole days: messages and requests 30–3650, empty guest accounts 7–365." };
  }
  if (!isSupabaseConfigured() || member.isDemo) return { error: DEMO_REFUSAL };

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: DEMO_REFUSAL };
  const { error } = await supabase.rpc("set_retention_policy", {
    p_chat_days: chat,
    p_closed_request_days: requests,
    p_empty_guest_days: guests,
  });
  if (error) return { error: "The policy was not saved. Nothing was changed." };
  revalidatePath("/staff/settings");
  return { notice: "Saved. The nightly clean-up uses these periods from now on." };
}

export async function placeHoldAction(
  _previous: RetentionActionState | undefined,
  formData: FormData,
): Promise<RetentionActionState> {
  const member = await requireClinicalStaff();
  const patientId = formData.get("patientId")?.toString() ?? "";
  const requestId = formData.get("requestId")?.toString() ?? "";
  const reason = formData.get("reason")?.toString().trim() ?? "";
  if (reason.length < 3) return { error: "Say why, for example “Access request received”." };
  if (!isSupabaseConfigured() || member.isDemo) return { error: DEMO_REFUSAL };

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: DEMO_REFUSAL };
  const { error } = await supabase.rpc("place_records_hold", { p_patient_id: patientId, p_reason: reason });
  if (error) return { error: "The hold was not placed. Nothing was changed." };
  revalidatePath(`/staff/inbox/${requestId}`);
  return { notice: "Hold placed. Nothing of this patient's will be deleted until you release it." };
}

export async function releaseHoldAction(
  _previous: RetentionActionState | undefined,
  formData: FormData,
): Promise<RetentionActionState> {
  const member = await requireClinicalStaff();
  const holdId = formData.get("holdId")?.toString() ?? "";
  const requestId = formData.get("requestId")?.toString() ?? "";
  if (!isSupabaseConfigured() || member.isDemo) return { error: DEMO_REFUSAL };

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: DEMO_REFUSAL };
  const { error } = await supabase.rpc("release_records_hold", { p_hold_id: holdId });
  if (error) return { error: "The hold was not released. Nothing was changed." };
  revalidatePath(`/staff/inbox/${requestId}`);
  return { notice: "Hold released. The normal retention periods apply again." };
}

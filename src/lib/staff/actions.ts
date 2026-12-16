"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { canTransition, transitionRequiresNote, type RequestStatus } from "@/lib/requests/status";
import { REQUEST_STATUSES } from "@/lib/requests/status";
import { requireClinicalStaff } from "./access";
import { loadRequestDetail } from "./queue";

export interface StaffActionState {
  readonly error?: string;
  readonly notice?: string;
}

function isRequestStatus(value: string): value is RequestStatus {
  return (REQUEST_STATUSES as readonly string[]).includes(value);
}

/**
 * Moves a request along.
 *
 * Three checks stand between a button press and a change: the caller must be
 * active clinical staff, the transition must be one the lifecycle allows, and
 * the database function checks both again for itself. The screen never decides
 * on its own.
 */
export async function transitionRequestAction(
  _previous: StaffActionState | undefined,
  formData: FormData,
): Promise<StaffActionState> {
  const member = await requireClinicalStaff();

  const requestId = formData.get("requestId")?.toString() ?? "";
  const toStatus = formData.get("toStatus")?.toString() ?? "";
  // The note itself never comes here: the pharmacist's device sealed it into
  // the patient's chat and sends only the message id.
  const noteMessageId = formData.get("noteMessageId")?.toString() ?? "";
  const hasNote = formData.get("hasNote")?.toString() === "1";
  if (noteMessageId && !/^[0-9a-f-]{36}$/i.test(noteMessageId)) {
    return { error: "That note could not be linked. Please try again." };
  }

  if (!requestId || !isRequestStatus(toStatus)) {
    return { error: "That is not a change this request can make." };
  }

  const detail = await loadRequestDetail(member, requestId);
  if (!detail) return { error: "That request could not be found." };

  if (!canTransition(detail.request.status, toStatus, "staff")) {
    return { error: "That is not a change this request can make." };
  }

  if (transitionRequiresNote(detail.request.status, toStatus, "staff") && !noteMessageId && !(member.isDemo && hasNote)) {
    return { error: "Write a short note for the patient before you do this." };
  }

  if (!isSupabaseConfigured() || member.isDemo) {
    // Never pretend. In the demo there is nothing to write to.
    return {
      error:
        "This is the demo dashboard, so nothing was changed. Connect Supabase to work on real requests.",
    };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: "The pharmacy system is not connected." };

  const { error } = await supabase.rpc("transition_service_request", {
    p_request_id: requestId,
    p_to_status: toStatus,
    p_note_message_id: noteMessageId || null,
  });
  if (error) return { error: error.message };

  revalidatePath("/staff", "layout");
  return { notice: "Updated." };
}

export async function assignRequestAction(
  _previous: StaffActionState | undefined,
  formData: FormData,
): Promise<StaffActionState> {
  const member = await requireClinicalStaff();

  const requestId = formData.get("requestId")?.toString() ?? "";
  const assignee = formData.get("assigneeId")?.toString() ?? "";
  if (!requestId) return { error: "That request could not be found." };

  if (!isSupabaseConfigured() || member.isDemo) {
    return {
      error:
        "This is the demo dashboard, so nothing was changed. Connect Supabase to work on real requests.",
    };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: "The pharmacy system is not connected." };

  const { error } = await supabase.rpc("assign_service_request", {
    p_request_id: requestId,
    p_assignee: assignee.length > 0 ? assignee : null,
  });
  if (error) return { error: error.message };

  revalidatePath("/staff", "layout");
  return { notice: "Assigned." };
}

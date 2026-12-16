import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface ChatConversationSummary {
  readonly id: string;
  readonly title: string;
}

/**
 * Conversation titles for the pharmacy inbox. Envelopes are not loaded here —
 * the browser fetches ciphertext and opens it with the device key.
 */
export async function loadChatConversations(): Promise<
  { ok: true; conversations: readonly ChatConversationSummary[] } | { ok: false }
> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false };

  const { data, error } = await supabase
    .from("chat_conversation")
    .select("id, patient_id")
    .order("created_at", { ascending: false });

  if (error || !data) return { ok: false };

  const patientIds = [...new Set(data.map((row) => String(row.patient_id)))];
  const names = new Map<string, string>();
  if (patientIds.length > 0) {
    const profiles = await supabase.from("patient_profile").select("id, full_name").in("id", patientIds);
    for (const profile of profiles.data ?? []) {
      const id = String(profile.id);
      const fullName = profile.full_name;
      names.set(id, typeof fullName === "string" && fullName.trim() ? fullName.trim() : "Patient");
    }
  }

  return {
    ok: true,
    conversations: data.map((row) => ({
      id: String(row.id),
      title: names.get(String(row.patient_id)) ?? "Patient",
    })),
  };
}

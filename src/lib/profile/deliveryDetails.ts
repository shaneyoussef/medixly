import "server-only";

import type { Viewer } from "@/lib/auth/session";
import { MAX_ADDRESS_LENGTH, MAX_NOTES_LENGTH, MAX_PHONE_LENGTH, type RefillDelivery } from "@/lib/chat/refill";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Delivery details already stored for this signed-in patient.
 *
 * The sign-in number is only a starting phone. A saved delivery number,
 * address, or note replaces that starting value. Guests have no profile
 * details to load.
 */
export async function loadSavedDelivery(viewer: Viewer): Promise<RefillDelivery | null> {
  if (viewer.isGuest) return null;

  const fallback: RefillDelivery = {
    phone: clip(viewer.phone ?? "", MAX_PHONE_LENGTH),
    address: "",
    notes: "",
  };

  const supabase = await createSupabaseServerClient();
  if (!supabase) return fallback;

  const { data, error } = await supabase
    .from("patient_profile")
    .select("phone_e164, delivery_phone, delivery_address, delivery_notes")
    .eq("id", viewer.id)
    .maybeSingle();

  if (error || !data) return fallback;

  const savedPhone = clip(text(data.delivery_phone), MAX_PHONE_LENGTH);
  const accountPhone = clip(text(data.phone_e164), MAX_PHONE_LENGTH);
  return {
    phone: savedPhone || accountPhone || fallback.phone,
    address: clip(text(data.delivery_address), MAX_ADDRESS_LENGTH),
    notes: clip(text(data.delivery_notes), MAX_NOTES_LENGTH),
  };
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function clip(value: string, max: number): string {
  return value.trim().slice(0, max);
}

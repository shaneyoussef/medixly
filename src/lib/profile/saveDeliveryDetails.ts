"use client";

import type { RefillDelivery } from "@/lib/chat/refill";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { deliveryProfileColumns } from "./deliveryFields";

/**
 * Writes the confirmed delivery card back onto the signed-in patient's own
 * profile. Guests and signed-out visitors are skipped. This never changes the
 * verified sign-in phone.
 */
export async function saveDeliveryDetails(delivery: RefillDelivery): Promise<boolean> {
  const supabase = createSupabaseBrowserClient();
  if (!supabase) return false;

  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user || data.user.is_anonymous === true) return false;

  const { error: updateError } = await supabase
    .from("patient_profile")
    .update(deliveryProfileColumns(delivery))
    .eq("id", data.user.id);

  return !updateError;
}

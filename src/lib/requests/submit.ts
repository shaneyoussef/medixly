"use client";

import { importPublicKey, sealMessage } from "@/lib/crypto/e2e";
import { loadOrCreateDeviceKey } from "@/lib/crypto/keyStore";
import type { SubmissionFailure } from "@/lib/chat/state";
import type { ServiceId } from "@/lib/services/registry";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export type SubmitResult =
  | { readonly ok: true; readonly requestId: string; readonly reference: string }
  | { readonly ok: false; readonly reason: SubmissionFailure };

/**
 * The additional data a request envelope is bound to. The dashboard must use
 * the same values to open it, so both sides build them here.
 */
export function requestSealContext(idempotencyKey: string, patientId: string) {
  return {
    conversationId: `request:${idempotencyKey}`,
    messageId: idempotencyKey,
    senderId: patientId,
  };
}

/**
 * Sends one finished card to the pharmacy.
 *
 * The details are sealed on this device to the pharmacy's published key —
 * the same seal as a chat message — and only the envelope is stored. The
 * patient's own device key (shared with chat) is published first so the
 * pharmacy can tell who sent it, and so the patient can read it back.
 * Retrying with the same key never creates a second request.
 */
export async function submitSealedRequest(options: {
  userId: string | null;
  serviceId: ServiceId;
  idempotencyKey: string;
  details: unknown;
}): Promise<SubmitResult> {
  if (!isSupabaseConfigured()) return { ok: false, reason: "not-connected" };
  if (!options.userId) return { ok: false, reason: "sign-in" };

  const supabase = createSupabaseBrowserClient();
  if (!supabase) return { ok: false, reason: "not-connected" };

  try {
    const key = await loadOrCreateDeviceKey(options.userId);

    const published = await supabase.rpc("publish_device_public_key", { p_public_key: key.publicKeySpki });
    if (published.error) {
      return { ok: false, reason: /another device/i.test(published.error.message) ? "other-device" : "error" };
    }

    const recipient = await supabase.rpc("request_recipient_key");
    if (recipient.error) return { ok: false, reason: "error" };
    const pharmacy = (recipient.data as { public_key: string }[] | null)?.[0];
    if (!pharmacy) return { ok: false, reason: "no-pharmacy" };

    const envelope = await sealMessage({
      plaintext: JSON.stringify(options.details),
      senderPrivateKey: key.privateKey,
      senderPublicKeySpki: key.publicKeySpki,
      recipientPublicKey: await importPublicKey(pharmacy.public_key),
      ...requestSealContext(options.idempotencyKey, options.userId),
    });

    const submitted = await supabase.rpc("submit_service_request", {
      p_service_id: options.serviceId,
      p_idempotency_key: options.idempotencyKey,
      p_envelope: envelope,
      p_sender_public_key: key.publicKeySpki,
    });
    const row = (submitted.data as { id: string; reference: string }[] | null)?.[0];
    if (submitted.error || !row) return { ok: false, reason: "error" };

    return { ok: true, requestId: row.id, reference: row.reference };
  } catch {
    return { ok: false, reason: "error" };
  }
}

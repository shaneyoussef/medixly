"use client";

import { importPublicKey, sealMessage } from "@/lib/crypto/e2e";
import { readDeviceKey } from "@/lib/crypto/keyStore";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { openSecureTransport } from "./secureTransport";

export type SealedNoteResult = { ok: true; messageId: string } | { ok: false; error: string };

/**
 * A pharmacist's note to one patient, sealed on this device and delivered as
 * an ordinary encrypted chat message. The server stores only the envelope, so
 * the words never leave this device readable.
 */
export async function sendSealedNote(input: {
  staffUserId: string;
  displayName: string;
  patientId: string;
  text: string;
}): Promise<SealedNoteResult> {
  const supabase = createSupabaseBrowserClient();
  if (!supabase) return { ok: false, error: "The pharmacy system is not connected." };

  const key = await readDeviceKey(input.staffUserId);
  if (!key) {
    return {
      ok: false,
      error: "This device doesn't hold the pharmacy key. Open the dashboard on the pharmacy's device, or restore the key with your recovery code.",
    };
  }

  const conversation = await supabase.rpc("ensure_chat_conversation", { p_patient_id: input.patientId });
  if (conversation.error || typeof conversation.data !== "string") {
    return { ok: false, error: "The patient's secure chat could not be opened." };
  }

  const transport = openSecureTransport({
    role: "pharmacy",
    userId: input.staffUserId,
    displayName: input.displayName,
    conversationId: conversation.data,
  });
  const recipient = (await transport.recipients())[0];
  if (!recipient) {
    return { ok: false, error: "The patient hasn't opened their secure chat on a device yet, so the note can't be sealed for them." };
  }

  const messageId = crypto.randomUUID();
  try {
    const envelope = await sealMessage({
      plaintext: input.text,
      senderPrivateKey: key.privateKey,
      senderPublicKeySpki: key.publicKeySpki,
      recipientPublicKey: await importPublicKey(recipient.publicKey),
      conversationId: transport.conversationId,
      messageId,
      senderId: transport.myUserId,
    });
    await transport.post({ id: messageId, envelope, senderPublicKey: key.publicKeySpki });
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error && error.message === "too-long"
          ? "The note is too long. Keep it shorter."
          : "The note could not be sent. Please try again.",
    };
  }
  return { ok: true, messageId };
}

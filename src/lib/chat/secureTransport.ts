/**
 * How a sealed envelope moves between the patient and the pharmacy.
 *
 * The live path writes ciphertext to Supabase. The preview path exchanges it
 * inside this browser. Neither path accepts plaintext.
 */

import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  DEMO_CONVERSATION_ID,
  DEMO_PATIENT_ID,
  DEMO_PHARMACY_ID,
  announceDemoKey,
  demoKeys,
  demoMessages,
  publishDemoMessage,
  subscribeDemoBus,
  type DemoMessage,
} from "./demoBus";

export interface RecipientKey {
  readonly userId: string;
  readonly publicKey: string;
  readonly displayName: string;
}

export interface SealedRecord {
  readonly id: string;
  readonly at: number;
  readonly senderId: string;
  readonly senderPublicKey: string;
  readonly envelope: string;
  readonly authorLabel: string | null;
}

export interface SecureTransport {
  readonly conversationId: string;
  readonly myUserId: string;
  publish(publicKey: string, displayName: string): Promise<void>;
  recipients(): Promise<readonly RecipientKey[]>;
  post(input: { id: string; envelope: string; senderPublicKey: string }): Promise<void>;
  list(): Promise<readonly SealedRecord[]>;
  subscribe(onChange: () => void): () => void;
}

export function openSecureTransport(options: {
  role: "patient" | "pharmacy";
  userId: string | null;
  displayName: string;
  conversationId?: string | null;
}): SecureTransport {
  const configured = isSupabaseConfigured();
  if (!configured) {
    return openDemoTransport(options.role, options.displayName);
  }
  if (!options.userId) {
    return new SignedOutTransport();
  }
  return openLiveTransport({
    role: options.role,
    userId: options.userId,
    displayName: options.displayName,
    conversationId: options.conversationId ?? null,
  });
}

function openDemoTransport(role: "patient" | "pharmacy", displayName: string): SecureTransport {
  const myUserId = role === "patient" ? DEMO_PATIENT_ID : DEMO_PHARMACY_ID;
  const otherUserId = role === "patient" ? DEMO_PHARMACY_ID : DEMO_PATIENT_ID;

  return {
    conversationId: DEMO_CONVERSATION_ID,
    myUserId,
    async publish(publicKey) {
      announceDemoKey({ userId: myUserId, publicKey, displayName });
    },
    async recipients() {
      return demoKeys()
        .filter((key) => key.userId === otherUserId)
        .map((key) => ({ userId: key.userId, publicKey: key.publicKey, displayName: key.displayName }));
    },
    async post(input) {
      const message: DemoMessage = {
        id: input.id,
        at: Date.now(),
        senderId: myUserId,
        senderPublicKey: input.senderPublicKey,
        envelope: input.envelope,
        authorLabel: role === "pharmacy" ? displayName : null,
      };
      publishDemoMessage(message);
    },
    async list() {
      return demoMessages().map(toRecord);
    },
    subscribe: subscribeDemoBus,
  };
}

function toRecord(message: DemoMessage): SealedRecord {
  return {
    id: message.id,
    at: message.at,
    senderId: message.senderId,
    senderPublicKey: message.senderPublicKey,
    envelope: message.envelope,
    authorLabel: message.authorLabel,
  };
}

class SignedOutTransport implements SecureTransport {
  readonly conversationId = "";
  readonly myUserId = "";

  async publish(): Promise<void> {
    throw new Error("signed-out");
  }

  async recipients(): Promise<readonly RecipientKey[]> {
    return [];
  }

  async post(): Promise<void> {
    throw new Error("signed-out");
  }

  async list(): Promise<readonly SealedRecord[]> {
    return [];
  }

  subscribe(): () => void {
    return () => {};
  }
}

interface LiveOptions {
  role: "patient" | "pharmacy";
  userId: string;
  displayName: string;
  conversationId: string | null;
}

function openLiveTransport(options: LiveOptions): SecureTransport {
  let conversationId = options.conversationId ?? "";

  return {
    get conversationId() {
      return conversationId;
    },
    myUserId: options.userId,
    async publish(publicKey) {
      const supabase = requireClient();
      const { error } = await supabase.rpc("publish_device_public_key", { p_public_key: publicKey });
      if (error) throw new Error(error.message);
    },
    async recipients() {
      const id = await ensureConversation();
      const supabase = requireClient();
      const { data, error } = await supabase.rpc("chat_recipient_keys", { p_conversation_id: id });
      if (error) throw new Error(error.message);
      if (!Array.isArray(data)) return [];
      return data.flatMap((row) => {
        if (!row || typeof row !== "object") return [];
        const record = row as Record<string, unknown>;
        if (typeof record.user_id !== "string" || typeof record.public_key !== "string") return [];
        return [
          {
            userId: record.user_id,
            publicKey: record.public_key,
            displayName: typeof record.display_name === "string" ? record.display_name : "Pharmacy",
          },
        ];
      });
    },
    async post(input) {
      const id = await ensureConversation();
      const supabase = requireClient();
      const { error } = await supabase.rpc("post_sealed_message", {
        p_conversation_id: id,
        p_client_message_id: input.id,
        p_envelope: input.envelope,
        p_sender_public_key: input.senderPublicKey,
      });
      if (error) throw new Error(error.message);
    },
    async list() {
      const id = await ensureConversation();
      const supabase = requireClient();
      const { data, error } = await supabase
        .from("chat_message")
        .select("client_message_id, sender_id, sender_public_key, envelope, author_label, created_at")
        .eq("conversation_id", id)
        .order("created_at", { ascending: true });
      if (error) throw new Error(error.message);
      return (data ?? []).flatMap((row) => {
        const record = row as Record<string, unknown>;
        if (
          typeof record.client_message_id !== "string" ||
          typeof record.sender_id !== "string" ||
          typeof record.sender_public_key !== "string" ||
          typeof record.envelope !== "string"
        ) {
          return [];
        }
        return [
          {
            id: record.client_message_id,
            at: typeof record.created_at === "string" ? Date.parse(record.created_at) : Date.now(),
            senderId: record.sender_id,
            senderPublicKey: record.sender_public_key,
            envelope: record.envelope,
            authorLabel: typeof record.author_label === "string" ? record.author_label : null,
          },
        ];
      });
    },
    subscribe(onChange) {
      const timer = setInterval(() => onChange(), 4000);
      return () => clearInterval(timer);
    },
  };

  async function ensureConversation(): Promise<string> {
    if (conversationId) return conversationId;
    if (options.role !== "patient") throw new Error("no-conversation");
    const supabase = requireClient();
    const { data, error } = await supabase.rpc("ensure_chat_conversation");
    if (error) throw new Error(error.message);
    if (typeof data !== "string" || data.length === 0) throw new Error("no-conversation");
    conversationId = data;
    return data;
  }
}

function requireClient() {
  const supabase = createSupabaseBrowserClient();
  if (!supabase) throw new Error("not-connected");
  return supabase;
}

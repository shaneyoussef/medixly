"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  envelopeRecipient,
  importPublicKey,
  openMessage,
  sealMessage,
} from "@/lib/crypto/e2e";
import { loadOrCreateDeviceKey } from "@/lib/crypto/keyStore";
import type { DeviceKeyPair } from "@/lib/crypto/e2e";
import { strings } from "@/lib/i18n/strings";
import {
  openSecureTransport,
  type SealedRecord,
  type SecureTransport,
} from "@/lib/chat/secureTransport";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export type EncryptionStatus =
  | "preparing"
  | "device-ready"
  | "ready"
  | "signed-out"
  | "other-device"
  | "error";

export interface SecureMessage {
  readonly id: string;
  readonly at: number;
  readonly text: string;
  readonly direction: "outgoing" | "incoming";
  readonly authorName: string;
  readonly delivery: "sending" | "sent" | "failed";
  readonly unreadable: boolean;
  readonly failureHint?: string;
}

interface PendingSend {
  message: SecureMessage;
  plaintext: string;
  envelope?: string;
}

/**
 * Loads this device's key, publishes the public half, and turns sealed
 * envelopes into the messages on screen. Plaintext exists only in this hook's
 * memory and in the device key store's private key — never in the transport.
 */
export function useEncryptedThread(options: {
  role: "patient" | "pharmacy";
  userId: string | null;
  displayName: string;
  /** Shown on the other party's messages when the envelope has no label. */
  peerName?: string;
  /** Null publishes the device key and does not open a thread. */
  conversationId?: string | null;
}): {
  messages: readonly SecureMessage[];
  status: EncryptionStatus;
  send: (text: string, id: string) => Promise<void>;
  retry: (id: string) => Promise<void>;
} {
  const { role, userId, displayName, peerName = "Pharmacy", conversationId = null } = options;
  const publishOnly = role === "pharmacy" && !conversationId;
  const signedOut = isSupabaseConfigured() && !userId;

  const [messages, setMessages] = useState<readonly SecureMessage[]>([]);
  const [status, setStatus] = useState<EncryptionStatus>(signedOut ? "signed-out" : "preparing");

  const transportRef = useRef<SecureTransport | null>(null);
  const keyRef = useRef<DeviceKeyPair | null>(null);
  const remoteRef = useRef<readonly SecureMessage[]>([]);
  const pendingRef = useRef(new Map<string, PendingSend>());
  const readyRef = useRef<Promise<void> | null>(null);
  const generation = useRef(0);

  const publishView = useCallback(() => {
    const remoteIds = new Set(remoteRef.current.map((message) => message.id));
    const extras = [...pendingRef.current.values()]
      .map((pending) => pending.message)
      .filter((message) => !remoteIds.has(message.id));
    const next = [...remoteRef.current, ...extras].sort((a, b) => a.at - b.at);
    setMessages((previous) => (sameMessages(previous, next) ? previous : next));
  }, []);

  const pull = useCallback(
    async (transport: SecureTransport, key: DeviceKeyPair) => {
      const recipients = await transport.recipients();
      setStatus(recipients.length > 0 ? "ready" : "device-ready");
      const records = await transport.list();
      const remote: SecureMessage[] = [];
      for (const record of records) {
        remote.push(await decryptRecord(record, transport, key, peerName));
      }
      for (const message of remote) pendingRef.current.delete(message.id);
      remoteRef.current = remote;
      publishView();
    },
    [peerName, publishView],
  );

  useEffect(() => {
    const token = generation.current + 1;
    generation.current = token;
    let unsubscribe = () => {};

    if (signedOut) {
      readyRef.current = Promise.resolve();
      return () => {
        generation.current += 1;
      };
    }

    const ready = (async () => {
      if (!globalThis.crypto?.subtle) {
        setStatus("error");
        return;
      }
      const transport = openSecureTransport({
        role,
        userId,
        displayName,
        conversationId,
      });
      const key = await loadOrCreateDeviceKey(transport.myUserId);
      if (generation.current !== token) return;
      transportRef.current = transport;
      keyRef.current = key;
      try {
        await transport.publish(key.publicKeySpki, displayName);
      } catch (error) {
        if (generation.current !== token) return;
        setStatus(isOtherDevice(error) ? "other-device" : "error");
        return;
      }
      if (generation.current !== token) return;
      if (publishOnly) {
        setStatus("device-ready");
        return;
      }
      await pull(transport, key);
      if (generation.current !== token) return;
      unsubscribe = transport.subscribe(() => {
        const current = transportRef.current;
        const currentKey = keyRef.current;
        if (!current || !currentKey || generation.current !== token) return;
        void pull(current, currentKey).catch(() => setStatus("error"));
      });
    })().catch(() => {
      if (generation.current === token) setStatus("error");
    });

    readyRef.current = ready;
    return () => {
      generation.current += 1;
      unsubscribe();
      transportRef.current = null;
      readyRef.current = null;
    };
  }, [conversationId, displayName, publishOnly, pull, role, signedOut, userId]);

  const fail = useCallback(
    (id: string, hint: string) => {
      const pending = pendingRef.current.get(id);
      if (!pending) return;
      pending.message = { ...pending.message, delivery: "failed", failureHint: hint };
      publishView();
    },
    [publishView],
  );

  const deliver = useCallback(
    async (id: string, plaintext: string, existingEnvelope?: string) => {
      if (signedOut) {
        fail(id, strings.encryption.signedOut);
        return;
      }
      await readyRef.current;
      const transport = transportRef.current;
      const key = keyRef.current;
      if (!transport || !key) {
        fail(id, strings.encryption.error);
        return;
      }
      try {
        const recipients = await transport.recipients();
        const recipient = recipients[0];
        if (!recipient) {
          setStatus("device-ready");
          fail(id, isSupabaseConfigured() ? strings.encryption.waiting : strings.encryption.unavailable);
          return;
        }
        const envelope =
          existingEnvelope ??
          (await sealMessage({
            plaintext,
            senderPrivateKey: key.privateKey,
            senderPublicKeySpki: key.publicKeySpki,
            recipientPublicKey: await importPublicKey(recipient.publicKey),
            conversationId: transport.conversationId,
            messageId: id,
            senderId: transport.myUserId,
          }));
        const pending = pendingRef.current.get(id);
        if (pending) pending.envelope = envelope;
        await transport.post({ id, envelope, senderPublicKey: key.publicKeySpki });
        await pull(transport, key);
      } catch (error) {
        if (isOtherDevice(error)) {
          setStatus("other-device");
          fail(id, strings.encryption.otherDevice);
          return;
        }
        const hint =
          error instanceof Error && error.message === "too-long"
            ? strings.encryption.tooLong
            : strings.encryption.unavailable;
        fail(id, hint);
      }
    },
    [fail, pull, signedOut],
  );

  const send = useCallback(
    async (text: string, id: string) => {
      const trimmed = text.trim();
      if (!trimmed || pendingRef.current.has(id)) return;
      pendingRef.current.set(id, {
        plaintext: trimmed,
        message: {
          id,
          at: Date.now(),
          text: trimmed,
          direction: "outgoing",
          authorName: displayName,
          delivery: "sending",
          unreadable: false,
        },
      });
      publishView();
      await deliver(id, trimmed);
    },
    [deliver, displayName, publishView],
  );

  const retry = useCallback(
    async (id: string) => {
      const pending = pendingRef.current.get(id);
      if (!pending) return;
      pending.message = { ...pending.message, delivery: "sending", failureHint: undefined };
      publishView();
      await deliver(id, pending.plaintext, pending.envelope);
    },
    [deliver, publishView],
  );

  return { messages, status, send, retry };
}

export function encryptionStatusText(status: EncryptionStatus, role: "patient" | "pharmacy"): string {
  switch (status) {
    case "preparing":
      return strings.encryption.preparing;
    case "ready":
      return role === "pharmacy" ? strings.encryption.staffReady : strings.encryption.ready;
    case "device-ready":
      if (role === "pharmacy") return strings.encryption.staffReady;
      return isSupabaseConfigured() ? strings.encryption.waiting : strings.encryption.demoWaiting;
    case "signed-out":
      return strings.encryption.signedOut;
    case "other-device":
      return strings.encryption.otherDevice;
    case "error":
      return strings.encryption.error;
    default: {
      const exhaustive: never = status;
      return exhaustive;
    }
  }
}

async function decryptRecord(
  record: SealedRecord,
  transport: SecureTransport,
  key: DeviceKeyPair,
  peerName: string,
): Promise<SecureMessage> {
  const outgoing = record.senderId === transport.myUserId;
  try {
    const peerPublicKeySpki = outgoing ? envelopeRecipient(record.envelope) : record.senderPublicKey;
    const text = await openMessage({
      envelope: record.envelope,
      privateKey: key.privateKey,
      peerPublicKeySpki,
      conversationId: transport.conversationId,
      messageId: record.id,
      senderId: record.senderId,
      senderPublicKeySpki: record.senderPublicKey,
    });
    return {
      id: record.id,
      at: record.at,
      text,
      direction: outgoing ? "outgoing" : "incoming",
      authorName: outgoing ? "You" : (record.authorLabel ?? peerName),
      delivery: "sent",
      unreadable: false,
    };
  } catch {
    return {
      id: record.id,
      at: record.at,
      text: strings.encryption.unreadable,
      direction: outgoing ? "outgoing" : "incoming",
      authorName: record.authorLabel ?? peerName,
      delivery: "sent",
      unreadable: true,
    };
  }
}

function sameMessages(left: readonly SecureMessage[], right: readonly SecureMessage[]): boolean {
  if (left.length !== right.length) return false;
  return left.every((message, index) => {
    const other = right[index];
    return (
      message.id === other.id &&
      message.text === other.text &&
      message.delivery === other.delivery &&
      message.unreadable === other.unreadable &&
      message.failureHint === other.failureHint &&
      message.authorName === other.authorName
    );
  });
}

function isOtherDevice(error: unknown): boolean {
  return error instanceof Error && /another device/i.test(error.message);
}

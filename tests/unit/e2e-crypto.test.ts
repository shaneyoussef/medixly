import { describe, expect, it } from "vitest";
import {
  generateDeviceKeyPair,
  openMessage,
  sealMessage,
} from "@/lib/crypto/e2e";
import { loadOrCreateDeviceKey, resetMemoryKeyStore } from "@/lib/crypto/keyStore";
import { resetDemoBus } from "@/lib/chat/demoBus";
import { openSecureTransport } from "@/lib/chat/secureTransport";

const CONVERSATION = "conversation-1";
const MESSAGE = "message-1";

describe("end-to-end message sealing", () => {
  it("lets the recipient open a message the sender sealed, and nobody else", async () => {
    const patient = await generateDeviceKeyPair();
    const pharmacy = await generateDeviceKeyPair();
    const stranger = await generateDeviceKeyPair();
    const plaintext = "Please refill the blue inhaler";

    const envelope = await sealMessage({
      plaintext,
      senderPrivateKey: patient.privateKey,
      senderPublicKeySpki: patient.publicKeySpki,
      recipientPublicKey: pharmacy.publicKey,
      conversationId: CONVERSATION,
      messageId: MESSAGE,
      senderId: "patient-1",
    });

    expect(envelope).not.toContain(plaintext);
    expect(envelope).not.toContain("plaintext");

    await expect(
      openMessage({
        envelope,
        privateKey: pharmacy.privateKey,
        peerPublicKeySpki: patient.publicKeySpki,
        conversationId: CONVERSATION,
        messageId: MESSAGE,
        senderId: "patient-1",
        senderPublicKeySpki: patient.publicKeySpki,
      }),
    ).resolves.toBe(plaintext);

    // The sender can read their own copy back with the recipient's public key.
    await expect(
      openMessage({
        envelope,
        privateKey: patient.privateKey,
        peerPublicKeySpki: pharmacy.publicKeySpki,
        conversationId: CONVERSATION,
        messageId: MESSAGE,
        senderId: "patient-1",
        senderPublicKeySpki: patient.publicKeySpki,
      }),
    ).resolves.toBe(plaintext);

    await expect(
      openMessage({
        envelope,
        privateKey: stranger.privateKey,
        peerPublicKeySpki: patient.publicKeySpki,
        conversationId: CONVERSATION,
        messageId: MESSAGE,
        senderId: "patient-1",
        senderPublicKeySpki: patient.publicKeySpki,
      }),
    ).rejects.toThrow();
  });

  it("refuses a ciphertext that was moved to another conversation", async () => {
    const patient = await generateDeviceKeyPair();
    const pharmacy = await generateDeviceKeyPair();
    const envelope = await sealMessage({
      plaintext: "hello",
      senderPrivateKey: patient.privateKey,
      senderPublicKeySpki: patient.publicKeySpki,
      recipientPublicKey: pharmacy.publicKey,
      conversationId: CONVERSATION,
      messageId: MESSAGE,
      senderId: "patient-1",
    });

    await expect(
      openMessage({
        envelope,
        privateKey: pharmacy.privateKey,
        peerPublicKeySpki: patient.publicKeySpki,
        conversationId: "some-other-conversation",
        messageId: MESSAGE,
        senderId: "patient-1",
        senderPublicKeySpki: patient.publicKeySpki,
      }),
    ).rejects.toThrow();
  });

  it("keeps the same device key until the store is cleared", async () => {
    resetMemoryKeyStore();
    const first = await loadOrCreateDeviceKey("user-1");
    const second = await loadOrCreateDeviceKey("user-1");
    expect(second.publicKeySpki).toBe(first.publicKeySpki);
  });
});

describe("preview transport", () => {
  it("delivers an envelope the pharmacy can open and that does not contain the text", async () => {
    resetDemoBus();
    resetMemoryKeyStore();

    const patientKey = await loadOrCreateDeviceKey("demo-patient");
    const pharmacyKey = await loadOrCreateDeviceKey("demo-pharmacy");
    const patient = openSecureTransport({ role: "patient", userId: null, displayName: "Ada" });
    const pharmacy = openSecureTransport({ role: "pharmacy", userId: null, displayName: "Sara Demo" });

    await patient.publish(patientKey.publicKeySpki, "Ada");
    await pharmacy.publish(pharmacyKey.publicKeySpki, "Sara Demo");

    const plaintext = "Need the blue inhaler";
    const envelope = await sealMessage({
      plaintext,
      senderPrivateKey: patientKey.privateKey,
      senderPublicKeySpki: patientKey.publicKeySpki,
      recipientPublicKey: pharmacyKey.publicKey,
      conversationId: patient.conversationId,
      messageId: "m-1",
      senderId: patient.myUserId,
    });

    await patient.post({ id: "m-1", envelope, senderPublicKey: patientKey.publicKeySpki });

    const stored = await pharmacy.list();
    expect(stored).toHaveLength(1);
    expect(JSON.stringify(stored)).not.toContain(plaintext);

    await expect(
      openMessage({
        envelope: stored[0].envelope,
        privateKey: pharmacyKey.privateKey,
        peerPublicKeySpki: stored[0].senderPublicKey,
        conversationId: pharmacy.conversationId,
        messageId: stored[0].id,
        senderId: stored[0].senderId,
        senderPublicKeySpki: stored[0].senderPublicKey,
      }),
    ).resolves.toBe(plaintext);
    expect(stored[0].authorLabel).toBeNull();
  });
});

import { beforeEach, describe, expect, it } from "vitest";
import { generateDeviceKeyPair, openMessage, sealMessage } from "@/lib/crypto/e2e";
import {
  formatRecoveryCode,
  generateRecoveryCode,
  isCompleteRecoveryCode,
  normalizeRecoveryCode,
  unwrapDeviceKey,
  wrapDeviceKey,
} from "@/lib/crypto/keyBackup";
import { readDeviceKey, resetMemoryKeyStore, saveDeviceKey } from "@/lib/crypto/keyStore";

// Low iteration count keeps the suite fast; production uses 600 000.
const FAST = 1_000;

describe("recovery codes", () => {
  it("generates 25 Crockford characters in five groups", () => {
    const code = generateRecoveryCode();
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{5}(-[0-9A-HJKMNP-TV-Z]{5}){4}$/);
    expect(isCompleteRecoveryCode(code)).toBe(true);
    expect(generateRecoveryCode()).not.toBe(code);
  });

  it("accepts the code however it was typed", () => {
    expect(normalizeRecoveryCode("ab1o-il 2x")).toBe("AB10112X");
    expect(formatRecoveryCode("abcdefghjkmnpqrstvwxyz012")).toBe("ABCDE-FGHJK-MNPQR-STVWX-YZ012");
    expect(isCompleteRecoveryCode("ABCDE-FGHJK")).toBe(false);
    expect(isCompleteRecoveryCode("ABCDE-FGHJK-MNPQR-STVWX-YZ01U")).toBe(false);
  });
});

describe("key backup", () => {
  beforeEach(() => resetMemoryKeyStore());

  it("restores the same key, which opens what was sealed to the original", async () => {
    const pharmacy = await generateDeviceKeyPair();
    const patient = await generateDeviceKeyPair();
    const code = generateRecoveryCode();
    const blob = await wrapDeviceKey({ userId: "pharmacist-1", key: pharmacy, code, iterations: FAST });
    expect(JSON.stringify(blob)).not.toContain(code);

    const envelope = await sealMessage({
      plaintext: "Metformin 500 mg",
      senderPrivateKey: patient.privateKey,
      senderPublicKeySpki: patient.publicKeySpki,
      recipientPublicKey: pharmacy.publicKey,
      conversationId: "c1",
      messageId: "m1",
      senderId: "patient-1",
    });

    // Typed in lower case with spaces on the new device.
    const restored = await unwrapDeviceKey({
      userId: "pharmacist-1",
      blob,
      code: code.toLowerCase().replaceAll("-", " "),
    });
    expect(restored.publicKeySpki).toBe(pharmacy.publicKeySpki);
    const opened = await openMessage({
      envelope,
      privateKey: restored.privateKey,
      peerPublicKeySpki: patient.publicKeySpki,
      senderPublicKeySpki: patient.publicKeySpki,
      conversationId: "c1",
      messageId: "m1",
      senderId: "patient-1",
    });
    expect(opened).toBe("Metformin 500 mg");

    await saveDeviceKey("pharmacist-1", restored);
    expect((await readDeviceKey("pharmacist-1"))?.publicKeySpki).toBe(pharmacy.publicKeySpki);
  });

  it("refuses a wrong code, another account, or a swapped public key", async () => {
    const pharmacy = await generateDeviceKeyPair();
    const other = await generateDeviceKeyPair();
    const code = generateRecoveryCode();
    const blob = await wrapDeviceKey({ userId: "pharmacist-1", key: pharmacy, code, iterations: FAST });

    await expect(unwrapDeviceKey({ userId: "pharmacist-1", blob, code: generateRecoveryCode() })).rejects.toThrow(
      "wrong-code",
    );
    await expect(unwrapDeviceKey({ userId: "someone-else", blob, code })).rejects.toThrow("wrong-code");
    await expect(
      unwrapDeviceKey({ userId: "pharmacist-1", blob: { ...blob, publicKey: other.publicKeySpki }, code }),
    ).rejects.toThrow("wrong-code");
  });

  it("reads no key on a device that never had one, without creating one", async () => {
    expect(await readDeviceKey("nobody")).toBeNull();
    expect(await readDeviceKey("nobody")).toBeNull();
  });
});

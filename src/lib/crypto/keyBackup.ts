/**
 * Recovery code for a device key.
 *
 * The pharmacist's private key is encrypted on the device with a key derived
 * from a random recovery code, and only that encrypted blob leaves the device.
 * Typing the code on a new device restores the same key pair, so everything
 * sealed to the pharmacy opens again. The server never sees the code or the
 * private key.
 */

import {
  bytesFromBase64Url,
  bytesToBase64Url,
  exportPrivateKey,
  importPrivateKey,
  importPublicKey,
  type DeviceKeyPair,
} from "./e2e";

/** Crockford base32: no I, L, O or U, so the code survives being read aloud. */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const RECOVERY_CODE_LENGTH = 25; // 125 bits
export const BACKUP_ITERATIONS = 600_000;

export interface KeyBackupBlob {
  readonly publicKey: string;
  readonly salt: string;
  readonly iterations: number;
  readonly nonce: string;
  readonly ciphertext: string;
}

/** A new random code, grouped for reading: XXXXX-XXXXX-XXXXX-XXXXX-XXXXX. */
export function generateRecoveryCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(RECOVERY_CODE_LENGTH));
  // 32 symbols divide 256 evenly, so masking keeps every symbol equally likely.
  const raw = Array.from(bytes, (byte) => ALPHABET[byte & 31]).join("");
  return formatRecoveryCode(raw);
}

export function formatRecoveryCode(code: string): string {
  return (normalizeRecoveryCode(code).match(/.{1,5}/g) ?? []).join("-");
}

/** Accepts the code however it was typed: any case, spaces or dashes, O for 0, I or L for 1. */
export function normalizeRecoveryCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
}

export function isCompleteRecoveryCode(input: string): boolean {
  const code = normalizeRecoveryCode(input);
  return code.length === RECOVERY_CODE_LENGTH && [...code].every((char) => ALPHABET.includes(char));
}

function aad(userId: string, publicKeySpki: string): BufferSource {
  return new TextEncoder().encode(`medixly-key-backup|v1|${userId}|${publicKeySpki}`) as BufferSource;
}

async function wrappingKey(code: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(normalizeRecoveryCode(code)) as BufferSource,
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** Encrypts this device's private key under the recovery code. */
export async function wrapDeviceKey(options: {
  userId: string;
  key: DeviceKeyPair;
  code: string;
  iterations?: number;
}): Promise<KeyBackupBlob> {
  const iterations = options.iterations ?? BACKUP_ITERATIONS;
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const pkcs8 = bytesFromBase64Url(await exportPrivateKey(options.key.privateKey));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce as BufferSource, additionalData: aad(options.userId, options.key.publicKeySpki) },
    await wrappingKey(options.code, salt, iterations),
    pkcs8 as BufferSource,
  );
  return {
    publicKey: options.key.publicKeySpki,
    salt: bytesToBase64Url(salt),
    iterations,
    nonce: bytesToBase64Url(nonce),
    ciphertext: bytesToBase64Url(new Uint8Array(ciphertext)),
  };
}

/**
 * Restores the key pair from a backup. Throws on a wrong code, a blob that was
 * changed, or a key that does not belong to the backup's public key.
 */
export async function unwrapDeviceKey(options: {
  userId: string;
  blob: KeyBackupBlob;
  code: string;
}): Promise<DeviceKeyPair> {
  const { blob } = options;
  let pkcs8: ArrayBuffer;
  try {
    pkcs8 = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: bytesFromBase64Url(blob.nonce) as BufferSource,
        additionalData: aad(options.userId, blob.publicKey),
      },
      await wrappingKey(options.code, bytesFromBase64Url(blob.salt), blob.iterations),
      bytesFromBase64Url(blob.ciphertext) as BufferSource,
    );
  } catch {
    throw new Error("wrong-code");
  }

  const privateKey = await importPrivateKey(bytesToBase64Url(new Uint8Array(pkcs8)));
  const publicKey = await importPublicKey(blob.publicKey);

  // The private key carries its own public half; it must be the published one.
  const privateJwk = await crypto.subtle.exportKey("jwk", privateKey);
  const publicJwk = await crypto.subtle.exportKey("jwk", publicKey);
  if (!privateJwk.x || privateJwk.x !== publicJwk.x) throw new Error("key-mismatch");

  return { privateKey, publicKey, publicKeySpki: blob.publicKey };
}

/**
 * End-to-end chat encryption.
 *
 * A message is sealed in the browser with AES-256-GCM. The key for that
 * encryption is derived, via X25519 and HKDF, from the sender's private key
 * and the recipient's public key. The private key never leaves the device
 * that created it. The server stores the sealed envelope and the public keys,
 * which are not enough to read the message.
 *
 * This is the Web Crypto implementation of that exchange. It does not decide
 * who is allowed to talk to whom — the database does — and it does not claim
 * that the rest of Medixly is end-to-end encrypted.
 */

export const E2E_ALGORITHM = "X25519-HKDF-SHA256-AES-256-GCM" as const;
export const E2E_VERSION = 1 as const;
export const MAX_PLAINTEXT_LENGTH = 4000;

const HKDF_SALT = new TextEncoder().encode("medixly-chat-v1");
const HKDF_INFO = new TextEncoder().encode("medixly-message");

export interface DeviceKeyPair {
  readonly publicKey: CryptoKey;
  readonly privateKey: CryptoKey;
  readonly publicKeySpki: string;
}

interface EnvelopeFields {
  readonly v: typeof E2E_VERSION;
  readonly alg: typeof E2E_ALGORITHM;
  readonly nonce: string;
  readonly ct: string;
  readonly to: string;
}

export async function generateDeviceKeyPair(): Promise<DeviceKeyPair> {
  const generated = await crypto.subtle.generateKey({ name: "X25519" }, true, ["deriveBits"]);
  if (!isKeyPair(generated)) throw new Error("expected a key pair");
  const publicKeySpki = await exportPublicKey(generated.publicKey);
  return { publicKey: generated.publicKey, privateKey: generated.privateKey, publicKeySpki };
}

function isKeyPair(value: CryptoKey | CryptoKeyPair): value is CryptoKeyPair {
  return "privateKey" in value && "publicKey" in value;
}

export async function exportPublicKey(key: CryptoKey): Promise<string> {
  return bytesToBase64Url(new Uint8Array(await crypto.subtle.exportKey("spki", key)));
}

export async function exportPrivateKey(key: CryptoKey): Promise<string> {
  return bytesToBase64Url(new Uint8Array(await crypto.subtle.exportKey("pkcs8", key)));
}

export async function importPublicKey(spki: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("spki", asBytes(bytesFromBase64Url(spki)), { name: "X25519" }, true, []);
}

export async function importPrivateKey(pkcs8: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("pkcs8", asBytes(bytesFromBase64Url(pkcs8)), { name: "X25519" }, true, [
    "deriveBits",
  ]);
}

export function isPublicKeySpki(value: string): boolean {
  return /^[A-Za-z0-9_-]{40,200}$/.test(value);
}

/**
 * Seals `plaintext` so only the holder of the recipient private key can open
 * it. The same pair of keys opens every message; each message still has its
 * own random nonce, and the additional data binds the ciphertext to this
 * conversation and sender so it cannot be moved to another thread.
 */
export async function sealMessage(options: {
  plaintext: string;
  senderPrivateKey: CryptoKey;
  senderPublicKeySpki: string;
  recipientPublicKey: CryptoKey;
  conversationId: string;
  messageId: string;
  senderId: string;
}): Promise<string> {
  if (options.plaintext.length === 0) {
    throw new Error("empty");
  }
  if (options.plaintext.length > MAX_PLAINTEXT_LENGTH) {
    throw new Error("too-long");
  }

  const recipientPublicKeySpki = await exportPublicKey(options.recipientPublicKey);
  const aes = await deriveAesKey(options.senderPrivateKey, options.recipientPublicKey);
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv: asBytes(nonce),
      additionalData: messageAad({
        conversationId: options.conversationId,
        messageId: options.messageId,
        senderId: options.senderId,
        senderPublicKeySpki: options.senderPublicKeySpki,
        recipientPublicKeySpki,
      }),
    },
    aes,
    asBytes(new TextEncoder().encode(options.plaintext)),
  );

  const envelope: EnvelopeFields = {
    v: E2E_VERSION,
    alg: E2E_ALGORITHM,
    nonce: bytesToBase64Url(nonce),
    ct: bytesToBase64Url(new Uint8Array(ciphertext)),
    to: recipientPublicKeySpki,
  };
  return JSON.stringify(envelope);
}

/**
 * Opens an envelope. `peerPublicKeySpki` is the other party: the sender's
 * public key when we received the message, or the recipient's public key
 * (`to`) when we sent it and want to read our own copy back.
 */
export async function openMessage(options: {
  envelope: string;
  privateKey: CryptoKey;
  peerPublicKeySpki: string;
  conversationId: string;
  messageId: string;
  senderId: string;
  senderPublicKeySpki: string;
}): Promise<string> {
  const envelope = parseEnvelope(options.envelope);
  const peer = await importPublicKey(options.peerPublicKeySpki);
  const aes = await deriveAesKey(options.privateKey, peer);
  const plaintext = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: asBytes(bytesFromBase64Url(envelope.nonce)),
      additionalData: messageAad({
        conversationId: options.conversationId,
        messageId: options.messageId,
        senderId: options.senderId,
        senderPublicKeySpki: options.senderPublicKeySpki,
        recipientPublicKeySpki: envelope.to,
      }),
    },
    aes,
    asBytes(bytesFromBase64Url(envelope.ct)),
  );
  return new TextDecoder().decode(plaintext);
}

export function envelopeRecipient(envelope: string): string {
  return parseEnvelope(envelope).to;
}

/** Web Crypto accepts views. The cast keeps TypeScript's BufferSource check happy. */
function asBytes(bytes: Uint8Array): BufferSource {
  return bytes as BufferSource;
}

function messageAad(parts: {
  conversationId: string;
  messageId: string;
  senderId: string;
  senderPublicKeySpki: string;
  recipientPublicKeySpki: string;
}): BufferSource {
  return asBytes(
    new TextEncoder().encode(
      [
        parts.conversationId,
        parts.messageId,
        parts.senderId,
        parts.senderPublicKeySpki,
        parts.recipientPublicKeySpki,
      ].join("|"),
    ),
  );
}

async function deriveAesKey(privateKey: CryptoKey, publicKey: CryptoKey): Promise<CryptoKey> {
  const shared = await crypto.subtle.deriveBits({ name: "X25519", public: publicKey }, privateKey, 256);
  const hkdf = await crypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: asBytes(HKDF_SALT), info: asBytes(HKDF_INFO) },
    hkdf,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

function parseEnvelope(envelope: string): EnvelopeFields {
  let parsed: unknown;
  try {
    parsed = JSON.parse(envelope);
  } catch {
    throw new Error("invalid-envelope");
  }
  if (!parsed || typeof parsed !== "object") throw new Error("invalid-envelope");
  const record = parsed as Record<string, unknown>;
  if (
    record.v !== E2E_VERSION ||
    record.alg !== E2E_ALGORITHM ||
    typeof record.nonce !== "string" ||
    typeof record.ct !== "string" ||
    typeof record.to !== "string" ||
    !isPublicKeySpki(record.to)
  ) {
    throw new Error("invalid-envelope");
  }
  if ("plaintext" in record || "text" in record || "body" in record) {
    throw new Error("invalid-envelope");
  }
  return {
    v: E2E_VERSION,
    alg: E2E_ALGORITHM,
    nonce: record.nonce,
    ct: record.ct,
    to: record.to,
  };
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
}

export function bytesFromBase64Url(value: string): Uint8Array {
  const padded = value.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

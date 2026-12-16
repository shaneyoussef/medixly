/**
 * The device's chat key.
 *
 * The private key is stored in IndexedDB on this device and nowhere else.
 * Message text is never written here. A new device generates a new key; it
 * cannot open messages that were sealed to the previous device, because that
 * private key was never uploaded.
 */

import {
  exportPrivateKey,
  generateDeviceKeyPair,
  importPrivateKey,
  importPublicKey,
  type DeviceKeyPair,
} from "./e2e";

const DB_NAME = "medixly-e2e";
const STORE = "device-keys";

interface StoredDeviceKey {
  userId: string;
  publicKeySpki: string;
  privateKeyPkcs8: string;
}

const memory = new Map<string, StoredDeviceKey>();

export async function loadOrCreateDeviceKey(userId: string): Promise<DeviceKeyPair> {
  const existing = await readStored(userId);
  if (existing) {
    return {
      publicKey: await importPublicKey(existing.publicKeySpki),
      privateKey: await importPrivateKey(existing.privateKeyPkcs8),
      publicKeySpki: existing.publicKeySpki,
    };
  }

  const created = await generateDeviceKeyPair();
  await writeStored({
    userId,
    publicKeySpki: created.publicKeySpki,
    privateKeyPkcs8: await exportPrivateKey(created.privateKey),
  });
  return created;
}

/** This device's key for the user, or null. Never creates one. */
export async function readDeviceKey(userId: string): Promise<DeviceKeyPair | null> {
  const existing = await readStored(userId);
  if (!existing) return null;
  return {
    publicKey: await importPublicKey(existing.publicKeySpki),
    privateKey: await importPrivateKey(existing.privateKeyPkcs8),
    publicKeySpki: existing.publicKeySpki,
  };
}

/** Stores a key restored from a recovery code, replacing any key on this device. */
export async function saveDeviceKey(userId: string, key: DeviceKeyPair): Promise<void> {
  await writeStored({
    userId,
    publicKeySpki: key.publicKeySpki,
    privateKeyPkcs8: await exportPrivateKey(key.privateKey),
  });
}

async function readStored(userId: string): Promise<StoredDeviceKey | null> {
  const db = await openDb();
  if (!db) return memory.get(userId) ?? null;

  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, "readonly").objectStore(STORE).get(userId);
    request.onsuccess = () => {
      db.close();
      resolve((request.result as StoredDeviceKey | undefined) ?? null);
    };
    request.onerror = () => {
      db.close();
      reject(request.error);
    };
  });
}

async function writeStored(record: StoredDeviceKey): Promise<void> {
  const db = await openDb();
  if (!db) {
    memory.set(record.userId, record);
    return;
  }

  await new Promise<void>((resolve, reject) => {
    const request = db.transaction(STORE, "readwrite").objectStore(STORE).put(record);
    request.onsuccess = () => {
      db.close();
      resolve();
    };
    request.onerror = () => {
      db.close();
      reject(request.error);
    };
  });
}

async function openDb(): Promise<IDBDatabase | null> {
  // Unit tests share a memory map. The browser keeps the key in IndexedDB.
  if (process.env.VITEST) return null;
  if (typeof indexedDB === "undefined" || typeof indexedDB.open !== "function") return null;

  try {
    return await new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: "userId" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } catch {
    return null;
  }
}

/** Used by tests that run without IndexedDB. Not part of the browser flow. */
export function resetMemoryKeyStore(): void {
  memory.clear();
}

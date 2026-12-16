"use client";

import type { DeviceKeyPair } from "@/lib/crypto/e2e";
import type { KeyBackupBlob } from "@/lib/crypto/keyBackup";
import { loadOrCreateDeviceKey, readDeviceKey } from "@/lib/crypto/keyStore";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

/**
 * Where this device stands with the pharmacist's key:
 * - `ready`         this device holds the published key and a backup exists
 * - `needs-backup`  this device holds the published key, but no recovery code is saved
 * - `restore`       the key is on another device and a recovery code can bring it here
 * - `lost`          the key is on another device and there is no backup
 */
export type KeyStatus =
  | { readonly state: "ready"; readonly key: DeviceKeyPair; readonly backupSavedAt: string }
  | { readonly state: "needs-backup"; readonly key: DeviceKeyPair }
  | { readonly state: "restore"; readonly backup: KeyBackupBlob }
  | { readonly state: "lost" }
  | { readonly state: "unavailable" };

export async function loadKeyStatus(userId: string): Promise<KeyStatus> {
  const supabase = createSupabaseBrowserClient();
  if (!supabase) return { state: "unavailable" };

  const published = await supabase.from("device_public_key").select("public_key").eq("user_id", userId).maybeSingle();
  if (published.error) return { state: "unavailable" };
  let publishedKey = (published.data?.public_key as string | undefined) ?? null;

  let local = await readDeviceKey(userId);
  if (!publishedKey) {
    // First time on any device: this device's key becomes the pharmacy key.
    local = local ?? (await loadOrCreateDeviceKey(userId));
    const { error } = await supabase.rpc("publish_device_public_key", { p_public_key: local.publicKeySpki });
    if (error) return { state: "unavailable" };
    publishedKey = local.publicKeySpki;
  }

  const backupRow = await supabase
    .from("key_backup")
    .select("public_key, salt, iterations, nonce, ciphertext, created_at")
    .eq("user_id", userId)
    .maybeSingle();
  const row = backupRow.data as (KeyBackupBlob & { public_key: string; created_at: string }) | null;
  const backup: KeyBackupBlob | null =
    row && row.public_key === publishedKey
      ? { publicKey: row.public_key, salt: row.salt, iterations: row.iterations, nonce: row.nonce, ciphertext: row.ciphertext }
      : null;

  if (local && local.publicKeySpki === publishedKey) {
    return backup && row ? { state: "ready", key: local, backupSavedAt: row.created_at } : { state: "needs-backup", key: local };
  }
  return backup ? { state: "restore", backup } : { state: "lost" };
}

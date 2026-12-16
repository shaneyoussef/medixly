"use client";

import { useState } from "react";
import { isCompleteRecoveryCode, unwrapDeviceKey, type KeyBackupBlob } from "@/lib/crypto/keyBackup";
import { saveDeviceKey } from "@/lib/crypto/keyStore";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

/** Brings the pharmacy key to this device from the recovery code. */
export function RecoveryCodeRestore({
  userId,
  backup,
  onSkip,
}: {
  userId: string;
  backup: KeyBackupBlob;
  onSkip: () => void;
}) {
  const [code, setCode] = useState("");
  const [state, setState] = useState<"idle" | "working" | "wrong" | "error">("idle");

  async function restore() {
    setState("working");
    try {
      const key = await unwrapDeviceKey({ userId, blob: backup, code });
      await saveDeviceKey(userId, key);
      await createSupabaseBrowserClient()?.rpc("record_key_restore");
      window.location.reload();
    } catch (error) {
      setState(error instanceof Error && error.message === "wrong-code" ? "wrong" : "error");
    }
  }

  return (
    <form
      className="flex flex-col gap-4"
      data-testid="recovery-restore"
      onSubmit={(event) => {
        event.preventDefault();
        if (isCompleteRecoveryCode(code)) void restore();
      }}
    >
      <div>
        <h2 className="text-xl font-semibold">Restore on this device</h2>
        <p className="mt-1 text-sm text-foreground-soft">
          Patient messages and requests are sealed to your other device. Enter your recovery code to open them here
          too.
        </p>
      </div>
      <input
        value={code}
        onChange={(event) => setCode(event.target.value)}
        placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"
        data-testid="recovery-input"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        className="rounded-xl border border-line bg-background px-3 py-2.5 font-mono tracking-wider"
      />
      {state === "wrong" && (
        <p role="alert" className="text-sm text-danger">
          That code does not match. Check each character and try again.
        </p>
      )}
      {state === "error" && (
        <p role="alert" className="text-sm text-danger">
          The key could not be restored on this device. Try again.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={!isCompleteRecoveryCode(code) || state === "working"}
          className="press rounded-full bg-brand px-5 py-2.5 text-sm font-semibold text-brand-contrast disabled:opacity-50"
        >
          {state === "working" ? "Restoring…" : "Restore"}
        </button>
        <button type="button" onClick={onSkip} className="text-sm font-medium text-foreground-muted underline">
          Not now
        </button>
      </div>
    </form>
  );
}

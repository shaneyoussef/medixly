"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import type { DeviceKeyPair } from "@/lib/crypto/e2e";
import { generateRecoveryCode, normalizeRecoveryCode, wrapDeviceKey } from "@/lib/crypto/keyBackup";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

/**
 * Shows a new recovery code once, asks the pharmacist to prove they kept it,
 * then stores the key encrypted under it. The code itself never leaves this
 * screen.
 */
export function RecoveryCodeSetup({
  userId,
  deviceKey,
  onDone,
  replacing = false,
}: {
  userId: string;
  deviceKey: DeviceKeyPair;
  onDone: () => void;
  replacing?: boolean;
}) {
  const [code] = useState(generateRecoveryCode);
  const [confirm, setConfirm] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "error">("idle");
  const [copied, setCopied] = useState(false);
  const lastGroup = code.slice(-5);
  const confirmed = normalizeRecoveryCode(confirm) === normalizeRecoveryCode(lastGroup);

  const fileText = `Medixly pharmacy recovery code\n\n${code}\n\nKeep this somewhere safe and offline, such as a password manager or the pharmacy safe.\nIt restores access to patient messages and requests on a new device.\n`;

  async function save() {
    const supabase = createSupabaseBrowserClient();
    if (!supabase || !confirmed) return;
    setState("saving");
    try {
      const blob = await wrapDeviceKey({ userId, key: deviceKey, code });
      const { error } = await supabase.rpc("save_key_backup", {
        p_public_key: blob.publicKey,
        p_salt: blob.salt,
        p_iterations: blob.iterations,
        p_nonce: blob.nonce,
        p_ciphertext: blob.ciphertext,
      });
      if (error) throw error;
      onDone();
    } catch {
      setState("error");
    }
  }

  return (
    <div className="flex flex-col gap-4" data-testid="recovery-setup">
      <div>
        <h2 className="text-xl font-semibold">{replacing ? "Make a new recovery code" : "Save your recovery code"}</h2>
        <p className="mt-1 text-sm text-foreground-soft">
          Patient messages and requests are sealed to this device. If it is lost or reset, this code is the only way
          to open them on a new one. Nobody else has it — not Medixly, not Supabase.
          {replacing && " Your old code stops working once you save this one."}
        </p>
      </div>

      <p
        data-testid="recovery-code"
        className="card select-all overflow-x-auto whitespace-nowrap px-3 py-3 text-center font-mono text-sm tracking-wide tabular-nums sm:text-lg"
      >
        {code}
      </p>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void navigator.clipboard?.writeText(code).then(() => setCopied(true))}
          className="btn-quiet btn-small"
        >
          {copied ? "Copied" : "Copy"}
        </button>
        <a
          href={`data:text/plain;charset=utf-8,${encodeURIComponent(fileText)}`}
          download="medixly-recovery-code.txt"
          className="btn-quiet btn-small"
        >
          Download
        </a>
        <button
          type="button"
          onClick={() => {
            const win = window.open("", "_blank", "width=480,height=360");
            if (!win) return;
            win.document.title = "Medixly recovery code";
            win.document.body.style.font = "16px -apple-system, sans-serif";
            win.document.body.innerText = fileText;
            win.print();
          }}
          className="btn-quiet btn-small"
        >
          Print
        </button>
      </div>

      <p className="flex items-start gap-2 text-xs text-foreground-muted">
        <Icon name="lock" className="mt-0.5 size-3.5 shrink-0" />
        Keep it in a password manager or printed in the pharmacy safe — not in an email or a photo on this phone.
      </p>

      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium">Type the last five characters to confirm you saved it</span>
        <input
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          data-testid="recovery-confirm"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={7}
          className="w-40 field font-mono tracking-wider"
        />
      </label>

      {state === "error" && (
        <p role="alert" className="text-sm text-danger">
          The recovery code was not saved. Check your connection and try again.
        </p>
      )}

      <button
        type="button"
        disabled={!confirmed || state === "saving"}
        onClick={() => void save()}
        data-testid="recovery-save"
        className="btn btn-small w-fit"
      >
        {state === "saving" ? "Saving…" : "I saved it — continue"}
      </button>
    </div>
  );
}

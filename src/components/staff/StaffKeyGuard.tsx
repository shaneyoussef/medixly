"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { loadKeyStatus, type KeyStatus } from "@/lib/staff/keyStatus";
import { RecoveryCodeRestore } from "./RecoveryCodeRestore";
import { RecoveryCodeSetup } from "./RecoveryCodeSetup";

/**
 * Makes sure the pharmacy key is safe and on this device. A pharmacist whose
 * key has no recovery code yet must save one before the dashboard opens; on a
 * new device, the code brings the key here. Runs in the browser because the
 * key lives in this device's storage.
 */
export function StaffKeyGuard({ staffUserId }: { staffUserId: string }) {
  const [status, setStatus] = useState<KeyStatus | null>(null);
  const [skippedRestore, setSkippedRestore] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void loadKeyStatus(staffUserId).then((next) => {
      if (!cancelled) setStatus(next);
    });
    return () => {
      cancelled = true;
    };
  }, [staffUserId]);

  if (!status || status.state === "ready" || status.state === "unavailable") return null;

  if (status.state === "needs-backup" || (status.state === "restore" && !skippedRestore)) {
    return (
      <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 overflow-y-auto bg-background">
        <div className="mx-auto max-w-lg px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-10">
          {status.state === "needs-backup" ? (
            <RecoveryCodeSetup
              userId={staffUserId}
              deviceKey={status.key}
              onDone={() => setStatus({ state: "ready", key: status.key, backupSavedAt: new Date().toISOString() })}
            />
          ) : (
            <RecoveryCodeRestore userId={staffUserId} backup={status.backup} onSkip={() => setSkippedRestore(true)} />
          )}
        </div>
      </div>
    );
  }

  return (
    <p role="note" className="flex items-start gap-2 bg-warning-soft px-4 py-2 text-xs text-warning">
      <Icon name="lock" className="mt-0.5 size-3.5 shrink-0" />
      {status.state === "restore"
        ? "Patient details and messages are sealed to your other device. Reload and enter your recovery code to open them here."
        : "Patient details and messages are sealed to your other device, and no recovery code was saved. Use that device; recovering without it needs an administrator, and earlier history stays sealed."}
    </p>
  );
}

"use client";

import { useEffect, useState } from "react";
import { loadKeyStatus, type KeyStatus } from "@/lib/staff/keyStatus";
import { RecoveryCodeSetup } from "./RecoveryCodeSetup";

/** Settings → Recovery code: when it was saved, and making a new one. */
export function RecoveryCodeSettings({ staffUserId }: { staffUserId: string | null }) {
  const [status, setStatus] = useState<KeyStatus | null>(null);
  const [replacing, setReplacing] = useState(false);

  useEffect(() => {
    if (!staffUserId) return;
    let cancelled = false;
    void loadKeyStatus(staffUserId).then((next) => {
      if (!cancelled) setStatus(next);
    });
    return () => {
      cancelled = true;
    };
  }, [staffUserId]);

  if (!staffUserId) {
    return (
      <p className="mt-2 text-sm text-foreground-muted" data-testid="recovery-settings">
        Not available in the demo. Once connected, a recovery code is required before the dashboard opens.
      </p>
    );
  }

  if (!status) return <p className="mt-2 text-sm text-foreground-muted">Checking…</p>;

  if (status.state === "ready" && replacing) {
    return (
      <div className="mt-3">
        <RecoveryCodeSetup
          userId={staffUserId}
          deviceKey={status.key}
          replacing
          onDone={() => {
            setReplacing(false);
            setStatus({ ...status, backupSavedAt: new Date().toISOString() });
          }}
        />
      </div>
    );
  }

  return (
    <div className="mt-2 flex flex-col gap-2 text-sm" data-testid="recovery-settings">
      {status.state === "ready" ? (
        <>
          <p>
            Saved on{" "}
            {new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(status.backupSavedAt))}.
          </p>
          <button
            type="button"
            onClick={() => setReplacing(true)}
            className="press w-fit rounded-full border border-line px-3.5 py-1.5 font-semibold hover:bg-foreground/5"
          >
            Make a new recovery code
          </button>
          <p className="text-xs text-foreground-muted">Do this if the code may have been seen by someone else.</p>
        </>
      ) : status.state === "restore" || status.state === "lost" ? (
        <p className="text-foreground-muted">
          The key is on your other device. Make a new code from that device.
        </p>
      ) : (
        <p className="text-foreground-muted">Not saved yet — you will be asked when the dashboard opens.</p>
      )}
    </div>
  );
}

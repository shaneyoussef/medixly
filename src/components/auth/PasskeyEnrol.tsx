"use client";

import { useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { strings } from "@/lib/i18n/strings";
import { Icon } from "@/components/ui/Icon";

/**
 * Offers to turn on device-lock sign-in (Face ID, Touch ID, Windows Hello)
 * after a proven sign-in. Never shown to guests or SSO accounts — Supabase
 * cannot register passkeys for either.
 */
export function PasskeyEnrol() {
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");

  const enrol = async () => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;
    setState("busy");
    const { error } = await supabase.auth.registerPasskey();
    setState(error ? "error" : "done");
  };

  if (state === "done") {
    return (
      <p className="rounded-2xl bg-surface-muted px-4 py-3 text-sm" data-testid="passkey-enrol-done">
        {strings.auth.passkeyEnrolDone}
      </p>
    );
  }

  return (
    <div className="rounded-2xl border border-line px-4 py-4">
      <p className="text-sm font-medium">{strings.auth.passkeyEnrolTitle}</p>
      <p className="mt-1 text-sm text-foreground-muted">{strings.auth.passkeyEnrolBody}</p>
      <button
        type="button"
        onClick={() => void enrol()}
        disabled={state === "busy"}
        data-testid="passkey-enrol"
        className="mt-3 w-full rounded-full border border-line px-4 py-3.5 font-semibold hover:bg-surface-muted disabled:opacity-60"
      >
        {state === "busy" ? strings.auth.working : strings.auth.passkeyEnrolAction}
      </button>
      {state === "error" && (
        <p role="alert" className="mt-2 flex items-start gap-2 text-sm text-danger">
          <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
          {strings.auth.passkeyError}
        </p>
      )}
    </div>
  );
}

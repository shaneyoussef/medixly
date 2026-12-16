"use client";

import { useState } from "react";
import { recordPasskeySignInAction } from "@/lib/auth/actions";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { strings } from "@/lib/i18n/strings";
import { Icon } from "@/components/ui/Icon";

/**
 * One-tap sign-in with the device lock (Face ID, Touch ID, Windows Hello).
 *
 * Passkeys are discoverable credentials: the device knows which account the
 * credential belongs to, so there is no identifier to type first. The
 * ceremony runs in the browser; the server action afterwards only records
 * the sign-in and routes an unfinished profile to the completion step.
 */
export function PasskeySignIn({ next }: { next: string }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!isSupabaseConfigured()) return null;

  const signIn = async () => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    setBusy(true);
    setError(null);
    const { error: signInError } = await supabase.auth.signInWithPasskey();
    if (signInError) {
      setBusy(false);
      setError(
        signInError.code === "webauthn_credential_not_found"
          ? strings.auth.passkeyUnavailable
          : strings.auth.passkeyError,
      );
      return;
    }

    // Hands over to the server: audit the sign-in, then route onward.
    const formData = new FormData();
    formData.set("next", next);
    await recordPasskeySignInAction(formData);
  };

  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={() => void signIn()}
        disabled={busy}
        data-testid="passkey-sign-in"
        className="w-full rounded-full border border-line px-4 py-3.5 font-semibold hover:bg-surface-muted disabled:opacity-60"
      >
        {busy ? strings.auth.working : strings.auth.passkeyAction}
      </button>
      {error && (
        <p role="alert" className="mt-2 flex items-start gap-2 text-sm text-danger">
          <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}

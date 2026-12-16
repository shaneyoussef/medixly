"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

/**
 * Second step of signing in to the dashboard: the code from the authenticator
 * app. Verification exchanges the session for one at the higher assurance
 * level, which is what the dashboard pages check for.
 */
export function MfaChallenge({ factorId }: { factorId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = useCallback(
    async (code: string) => {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) {
        setError("The account service is not connected in this build.");
        return;
      }

      setBusy(true);
      setError(null);

      const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
      if (verifyError) {
        setError("That code was not accepted. Codes change every 30 seconds — try the current one.");
        setBusy(false);
        return;
      }

      router.refresh();
      router.replace("/staff");
    },
    [factorId, router],
  );

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const value = new FormData(event.currentTarget).get("code")?.toString().trim() ?? "";
        if (/^\d{6}$/.test(value)) void submit(value);
        else setError("Enter the 6-digit code your app is showing.");
      }}
    >
      <label htmlFor="mfa-challenge-code" className="mb-1 block text-sm font-medium">
        Code from your authenticator app
      </label>
      <input
        id="mfa-challenge-code"
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        required
        autoFocus
        data-testid="mfa-challenge-code"
        className="w-full card rounded-[22px] px-3.5 py-3 text-base outline-none focus:border-brand"
      />

      {error && (
        <p role="alert" className="mt-2 flex items-start gap-2 text-sm text-danger">
          <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        data-testid="mfa-challenge-submit"
        className="mt-3 w-full rounded-full bg-brand px-4 py-3.5 font-semibold text-brand-contrast hover:bg-brand-strong disabled:opacity-60"
      >
        {busy ? "Checking…" : "Open the dashboard"}
      </button>
    </form>
  );
}

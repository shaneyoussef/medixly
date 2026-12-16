"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Phase = "loading" | "ready" | "verifying" | "unavailable";

/**
 * Sets up an authenticator app as the second factor.
 *
 * Enrolment has to happen in the browser: Supabase returns the QR code once,
 * at the moment the factor is created, and it is never retrievable again.
 * Any half-finished factor from a previous attempt is cleared first so they
 * cannot pile up.
 */
export function MfaEnrol() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("loading");
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    // React runs effects twice in development; enrolling twice would leave a
    // stray factor behind.
    if (started.current) return;
    started.current = true;

    void (async () => {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) {
        setPhase("unavailable");
        return;
      }

      // `totp` lists verified factors only; a setup abandoned half way sits in
      // `all` as unverified and would block a new one with the same name.
      const { data: existing } = await supabase.auth.mfa.listFactors();
      for (const factor of existing?.all ?? []) {
        if (factor.factor_type === "totp" && factor.status !== "verified") {
          await supabase.auth.mfa.unenroll({ factorId: factor.id });
        }
      }

      const { data, error: enrolError } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        // Named explicitly: without an issuer the auth service cannot draw
        // the QR code, and the authenticator app shows "Medixly" for it.
        issuer: "Medixly",
        friendlyName: `Authenticator ${new Date().toISOString().slice(0, 16).replace("T", " ")}`,
      });

      if (enrolError || !data) {
        // The auth service labels the authenticator entry with the account's
        // email, so an account with only a phone number cannot start.
        setError(
          enrolError && /qr code/i.test(enrolError.message)
            ? "Two-step login needs an email address on this account. Add one on your account page, then come back."
            : (enrolError?.message ?? "We could not start the setup. Try again."),
        );
        setPhase("unavailable");
        return;
      }

      setFactorId(data.id);
      setQrCode(data.totp.qr_code);
      setSecret(data.totp.secret);
      setPhase("ready");
    })();
  }, []);

  const confirm = useCallback(
    async (code: string) => {
      const supabase = createSupabaseBrowserClient();
      if (!supabase || !factorId) return;

      setPhase("verifying");
      setError(null);

      const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({
        factorId,
        code,
      });

      if (verifyError) {
        setError("That code was not accepted. Codes change every 30 seconds — try the current one.");
        setPhase("ready");
        return;
      }

      router.refresh();
      router.replace("/staff");
    },
    [factorId, router],
  );

  if (phase === "unavailable") {
    return (
      <div className="rounded-2xl bg-warning-soft px-4 py-3 text-sm text-warning">
        {error ?? "Two-step login needs the account service, which is not connected in this build."}
      </div>
    );
  }

  if (phase === "loading" || !qrCode) {
    return <p className="text-sm text-foreground-muted">Preparing your setup code…</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <ol className="flex flex-col gap-3 text-sm">
        <li>
          <span className="font-medium">1. Install an authenticator app</span>
          <p className="text-foreground-muted">
            Google Authenticator, Microsoft Authenticator or 1Password all work.
          </p>
        </li>
        <li>
          <span className="font-medium">2. Scan this</span>
          <div className="mt-2 w-fit rounded-2xl border border-line bg-white p-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- inline SVG data from Supabase, not a remote asset */}
            <img
              src={`data:image/svg+xml;utf-8,${encodeURIComponent(qrCode)}`}
              alt="Setup code for your authenticator app"
              width={180}
              height={180}
              data-testid="mfa-qr"
            />
          </div>
          {secret && (
            <details className="mt-2">
              <summary className="cursor-pointer text-sm text-brand-ink">Cannot scan it?</summary>
              <p className="mt-1 text-xs text-foreground-muted">Type this into the app instead:</p>
              <code className="mt-1 block break-all rounded-xl bg-surface-muted px-3 py-2 font-mono text-xs">
                {secret}
              </code>
            </details>
          )}
        </li>
      </ol>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          const value = new FormData(event.currentTarget).get("code")?.toString().trim() ?? "";
          if (/^\d{6}$/.test(value)) void confirm(value);
          else setError("Enter the 6-digit code your app is showing.");
        }}
      >
        <label htmlFor="mfa-code" className="mb-1 block text-sm font-medium">
          3. Enter the code your app shows
        </label>
        <input
          id="mfa-code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          required
          data-testid="mfa-code"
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
          disabled={phase === "verifying"}
          data-testid="mfa-confirm"
          className="mt-3 w-full rounded-full bg-brand px-4 py-3.5 font-semibold text-brand-contrast hover:bg-brand-strong disabled:opacity-60"
        >
          {phase === "verifying" ? "Checking…" : "Turn on two-step login"}
        </button>
      </form>
    </div>
  );
}

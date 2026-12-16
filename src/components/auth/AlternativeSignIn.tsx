"use client";

import { useActionState } from "react";
import { continueAsGuestAction, signInWithProviderAction } from "@/lib/auth/actions";
import { strings } from "@/lib/i18n/strings";
import type { AuthFormState } from "@/lib/auth/validation";
import { FormMessages } from "./FormMessages";
import { SubmitButton } from "./SubmitButton";

/**
 * Google and guest access.
 *
 * Each is a real server action. When the provider is not switched on, the
 * action reports that plainly — the button never appears to succeed.
 */
export function AlternativeSignIn({ next, showGuest = true }: { next: string; showGuest?: boolean }) {
  const [providerState, providerAction] = useActionState<AuthFormState | undefined, FormData>(
    signInWithProviderAction,
    undefined,
  );
  const [guestState, guestAction] = useActionState<AuthFormState | undefined, FormData>(
    continueAsGuestAction,
    undefined,
  );

  return (
    <div className="mt-5">
      <div className="mb-5 flex items-center gap-3 text-[13px] text-foreground-muted">
        <span className="h-px flex-1 bg-hairline" />
        {strings.auth.orDivider}
        <span className="h-px flex-1 bg-hairline" />
      </div>

      <FormMessages state={providerState} />

      <div className="flex flex-col gap-2">
        <form action={providerAction}>
          <input type="hidden" name="provider" value="google" />
          <input type="hidden" name="next" value={next} />
          <SubmitButton label={strings.auth.google} variant="secondary" testId="google-sign-in" />
        </form>
      </div>

      {showGuest && (
        <div className="mt-5 border-t border-line pt-4">
          <FormMessages state={guestState} />
          <form action={guestAction}>
            <input type="hidden" name="next" value={next} />
            <SubmitButton label={strings.auth.guestAction} variant="secondary" testId="guest-sign-in" />
          </form>
          <p className="mt-2 text-xs text-foreground-muted">{strings.auth.guestExplainer}</p>
        </div>
      )}
    </div>
  );
}

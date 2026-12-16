"use client";

import { useActionState } from "react";
import { strings } from "@/lib/i18n/strings";
import type { AuthAction, AuthFormState } from "@/lib/auth/validation";
import { Field } from "./Field";
import { FormMessages } from "./FormMessages";
import { SubmitButton } from "./SubmitButton";

/**
 * Step one of every identity flow: the mobile number, and nothing else.
 * The same screen serves a new patient and a returning one, so it never
 * reveals which of the two they are.
 */
export function PhoneStep({
  action,
  submitLabel = strings.auth.continueAction,
  next,
  testId = "submit-phone",
}: {
  action: AuthAction;
  submitLabel?: string;
  next?: string;
  testId?: string;
}) {
  const [state, formAction] = useActionState<AuthFormState | undefined, FormData>(action, undefined);

  return (
    <form action={formAction} noValidate>
      <FormMessages state={state} />
      {next !== undefined && <input type="hidden" name="next" value={next} />}

      <Field
        name="phone"
        label={strings.auth.phoneLabel}
        hint={strings.auth.phoneHint}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        autoFocus
        errors={state?.fieldErrors?.phone}
      />

      <SubmitButton label={submitLabel} testId={testId} />
    </form>
  );
}

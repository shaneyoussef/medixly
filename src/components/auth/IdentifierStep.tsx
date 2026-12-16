"use client";

import { useActionState } from "react";
import { strings } from "@/lib/i18n/strings";
import type { AuthAction, AuthFormState } from "@/lib/auth/validation";
import { Field } from "./Field";
import { FormMessages } from "./FormMessages";
import { SubmitButton } from "./SubmitButton";

/**
 * Step one of every identity flow: an email address or a mobile number, and
 * nothing else. The same screen serves a new patient and a returning one, so
 * it never reveals which of the two they are.
 */
export function IdentifierStep({
  action,
  submitLabel = strings.auth.continueAction,
  next,
  testId = "submit-identifier",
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
        name="identifier"
        label={strings.auth.identifierLabel}
        hint={strings.auth.identifierHint}
        type="text"
        inputMode="email"
        autoComplete="username"
        autoFocus
        errors={state?.fieldErrors?.identifier}
      />

      <SubmitButton label={submitLabel} testId={testId} />
    </form>
  );
}

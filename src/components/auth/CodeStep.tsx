"use client";

import { useActionState } from "react";
import { strings } from "@/lib/i18n/strings";
import type { AuthAction, AuthFormState } from "@/lib/auth/validation";
import { Field } from "./Field";
import { FormMessages } from "./FormMessages";
import { SubmitButton } from "./SubmitButton";

/** Step two: the texted code. One field, then the patient is in. */
export function CodeStep({
  action,
  changeNumberAction,
  submitLabel = strings.auth.codeAction,
  next,
  testId = "submit-code",
}: {
  action: AuthAction;
  changeNumberAction: () => Promise<void>;
  submitLabel?: string;
  next?: string;
  testId?: string;
}) {
  const [state, formAction] = useActionState<AuthFormState | undefined, FormData>(action, undefined);

  return (
    <>
      <form action={formAction} noValidate>
        <FormMessages state={state} />
        {next !== undefined && <input type="hidden" name="next" value={next} />}

        <Field
          name="code"
          label={strings.auth.codeLabel}
          hint={strings.auth.codeHint}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          autoFocus
          errors={state?.fieldErrors?.code}
        />

        <SubmitButton label={submitLabel} testId={testId} />
      </form>

      <form action={changeNumberAction} className="mt-2">
        <SubmitButton
          label={strings.auth.changeNumber}
          variant="secondary"
          testId="change-number"
        />
      </form>
    </>
  );
}

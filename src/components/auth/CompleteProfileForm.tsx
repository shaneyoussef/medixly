"use client";

import { useActionState } from "react";
import { completeProfileAction } from "@/lib/auth/actions";
import { strings } from "@/lib/i18n/strings";
import type { AuthFormState } from "@/lib/auth/validation";
import { Field } from "./Field";
import { FormMessages } from "./FormMessages";
import { SubmitButton } from "./SubmitButton";

/**
 * The one-time finish-setting-up form: a name, plus whichever sign-in channel
 * the account does not have yet. Shown only after a proven sign-in.
 */
export function CompleteProfileForm({
  next,
  needsPhone,
  needsEmail,
  needsAddress,
  needsDateOfBirth,
  defaultName,
}: {
  next: string;
  needsPhone: boolean;
  needsEmail: boolean;
  needsAddress: boolean;
  needsDateOfBirth: boolean;
  defaultName: string;
}) {
  const [state, formAction] = useActionState<AuthFormState | undefined, FormData>(
    completeProfileAction,
    undefined,
  );

  return (
    <form action={formAction} noValidate>
      <FormMessages state={state} />
      <input type="hidden" name="next" value={next} />

      <Field
        name="fullName"
        label={strings.complete.nameLabel}
        hint={strings.complete.nameHint}
        autoComplete="name"
        autoFocus
        defaultValue={defaultName}
        errors={state?.fieldErrors?.fullName}
      />

      {needsDateOfBirth && (
        <Field
          name="dateOfBirth"
          label={strings.complete.dateOfBirthLabel}
          hint={strings.complete.dateOfBirthHint}
          type="date"
          autoComplete="bday"
          errors={state?.fieldErrors?.dateOfBirth}
        />
      )}

      {needsAddress && (
        <Field
          name="address"
          label={strings.complete.addressLabel}
          hint={strings.complete.addressHint}
          autoComplete="street-address"
          errors={state?.fieldErrors?.address}
        />
      )}

      {needsPhone && (
        <Field
          name="phone"
          label={strings.complete.phoneLabel}
          hint={strings.complete.phoneHint}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          errors={state?.fieldErrors?.phone}
        />
      )}

      {needsEmail && (
        <Field
          name="email"
          label={strings.complete.emailLabel}
          hint={strings.complete.emailHint}
          type="email"
          inputMode="email"
          autoComplete="email"
          errors={state?.fieldErrors?.email}
        />
      )}

      <SubmitButton label={strings.complete.action} testId="complete-profile" />
    </form>
  );
}

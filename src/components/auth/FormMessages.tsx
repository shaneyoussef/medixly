"use client";

import { Icon } from "@/components/ui/Icon";
import type { AuthFormState } from "@/lib/auth/validation";

/** Form-level error and notice, announced to screen readers when they appear. */
export function FormMessages({ state }: { state: AuthFormState | undefined }) {
  if (!state?.formError && !state?.notice) return null;

  return (
    <div aria-live="polite">
      {state.formError && (
        <p
          data-testid="form-error"
          className="mb-3 flex items-start gap-2 rounded-2xl bg-danger-soft px-3 py-2 text-sm text-danger"
        >
          <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
          {state.formError}
        </p>
      )}
      {state.notice && (
        <p
          data-testid="form-notice"
          className="mb-3 flex items-start gap-2 rounded-2xl bg-warning-soft px-3 py-2 text-sm text-warning"
        >
          <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
          {state.notice}
        </p>
      )}
    </div>
  );
}

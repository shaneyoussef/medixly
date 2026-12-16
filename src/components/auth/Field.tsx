"use client";

import { useId } from "react";

/**
 * One labelled input. Medixly has no passwords, so this only ever collects a
 * mobile number or a texted code — both of which the patient should be able to
 * read back while typing.
 */
export function Field({
  name,
  label,
  hint,
  type = "text",
  autoComplete,
  inputMode,
  maxLength,
  autoFocus = false,
  defaultValue,
  errors,
}: {
  name: string;
  label: string;
  hint?: string;
  type?: "text" | "tel" | "email" | "date";
  autoComplete?: string;
  inputMode?: "text" | "tel" | "numeric" | "email";
  maxLength?: number;
  autoFocus?: boolean;
  defaultValue?: string;
  errors?: readonly string[];
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const hasError = (errors?.length ?? 0) > 0;

  const describedBy = [hint ? hintId : null, hasError ? errorId : null].filter(Boolean).join(" ");

  return (
    <div className="mb-4">
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-semibold text-foreground-soft">
        {label}
      </label>

      <input
        id={id}
        name={name}
        type={type}
        required
        autoComplete={autoComplete}
        inputMode={inputMode}
        maxLength={maxLength}
        autoFocus={autoFocus}
        defaultValue={defaultValue}
        aria-invalid={hasError || undefined}
        aria-describedby={describedBy || undefined}
        data-testid={`field-${name}`}
        className={`h-11 w-full rounded-[13px] border bg-surface px-3.5 text-base outline-none hover:border-line-strong focus:border-brand ${
          hasError ? "border-danger" : "border-line"
        }`}
      />

      {hint && (
        <p id={hintId} className="mt-1 text-xs text-foreground-muted">
          {hint}
        </p>
      )}
      {hasError && (
        <p
          id={errorId}
          data-testid={`error-${name}`}
          className="mt-1 text-xs font-medium text-danger"
        >
          {errors!.join(" ")}
        </p>
      )}
    </div>
  );
}

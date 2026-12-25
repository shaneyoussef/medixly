"use client";

import { useFormStatus } from "react-dom";
import { strings } from "@/lib/i18n/strings";

export function SubmitButton({
  label,
  variant = "primary",
  testId,
}: {
  label: string;
  variant?: "primary" | "secondary";
  testId?: string;
}) {
  const { pending } = useFormStatus();

  return (
    <button type="submit" disabled={pending} data-testid={testId} className={`${variant === "primary" ? "btn" : "btn-quiet"} w-full`}>
      {pending ? `${strings.auth.working}…` : label}
    </button>
  );
}

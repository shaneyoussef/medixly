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

  const base =
    "h-11 w-full rounded-full px-4 text-[15px] font-semibold transition-colors disabled:opacity-60";
  const look =
    variant === "primary"
      ? "bg-brand text-brand-contrast hover:bg-brand-strong"
      : "border border-line bg-transparent hover:border-line-strong";

  return (
    <button type="submit" disabled={pending} data-testid={testId} className={`${base} ${look}`}>
      {pending ? `${strings.auth.working}…` : label}
    </button>
  );
}

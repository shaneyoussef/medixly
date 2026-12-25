import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { Logo } from "@/components/ui/Logo";
import { strings } from "@/lib/i18n/strings";

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
  configured,
  formError,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
  configured: boolean;
  formError?: string;
}) {
  return (
    <main className="min-h-[100dvh] bg-panel">
      <div className="mx-auto flex w-full max-w-md flex-col gap-5 px-5 py-6">
      <div className="flex items-baseline justify-between gap-4">
        <Link href="/chat" className="w-fit" aria-label="Back to Medixly">
          <Logo className="text-xl" />
        </Link>
        <span className="text-xs text-foreground-muted">
          {strings.auth.portalLabel}
        </span>
      </div>

      {!configured && (
        <p
          role="note"
          data-testid="auth-not-configured"
          className="flex items-start gap-2 note px-3 py-2 text-xs"
        >
          <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
          {strings.auth.notConnected}
        </p>
      )}

      {formError && (
        <p
          role="alert"
          data-testid="page-error"
          className="flex items-start gap-2 note px-3 py-2 text-sm"
        >
          <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
          {formError}
        </p>
      )}

      <div className="mt-2">
        <h1 className="display text-title">{title}</h1>
        <p className="mt-4 text-base text-foreground-soft">{subtitle}</p>
        <div className="mt-6">{children}</div>
      </div>

      <div className="text-sm">{footer}</div>
      </div>
    </main>
  );
}

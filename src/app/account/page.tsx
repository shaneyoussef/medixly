import Link from "next/link";
import { Logo } from "@/components/ui/Logo";
import { PasskeyEnrol } from "@/components/auth/PasskeyEnrol";
import { signOutAction } from "@/lib/auth/actions";
import { getViewer } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { strings } from "@/lib/i18n/strings";

// This page depends on who is signed in, so it must never be cached as a
// static page built before the session existed.
export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const viewer = await getViewer();
  const configured = isSupabaseConfigured();

  return (
    <main className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col gap-4 px-4 py-6">
      <Link href="/chat" className="w-fit" aria-label="Back to Medixly">
        <Logo />
      </Link>

      <div className="rounded-2xl border border-line bg-surface px-4 py-5">
        <h1 className="display text-[32px] leading-[34px]">{strings.menu.account}</h1>

        {!configured && (
          <p className="mt-3 rounded-2xl bg-warning-soft px-3 py-2 text-xs text-warning">
            {strings.auth.notConnected}
          </p>
        )}

        {viewer && !viewer.isGuest && (
          <>
            <p className="mt-3 text-sm text-foreground-muted">
              {strings.auth.signedInAs}{" "}
              <span className="font-medium text-foreground">
                {viewer.fullName ?? viewer.phone ?? viewer.email}
              </span>
            </p>

            {/* Passkeys need a confirmed, non-SSO account: guests and Google
                sign-ins cannot register one (Supabase limitation). */}
            {!viewer.providers.some((p) => p !== "phone" && p !== "email") && (
              <div className="mt-4">
                <PasskeyEnrol />
              </div>
            )}

            <form action={signOutAction} className="mt-4">
              <button
                type="submit"
                data-testid="sign-out"
                className="w-full rounded-full border border-line px-4 py-3.5 font-semibold hover:bg-surface-muted"
              >
                {strings.auth.signOutAction}
              </button>
            </form>
          </>
        )}

        {viewer?.isGuest && (
          <>
            <p className="mt-3 text-sm text-foreground-muted">{strings.auth.guestSession}</p>
            <div className="mt-4 rounded-2xl border border-line px-3 py-3">
              <p className="text-sm font-medium">{strings.upgrade.cardTitle}</p>
              <p className="mt-1 text-sm text-foreground-muted">{strings.upgrade.cardBody}</p>
              <Link
                href="/account/upgrade"
                data-testid="start-upgrade"
                className="mt-3 block w-full rounded-full bg-brand px-4 py-3.5 text-center font-semibold text-brand-contrast hover:bg-brand-strong"
              >
                {strings.upgrade.cardAction}
              </Link>
            </div>
          </>
        )}

        {!viewer && (
          <div className="mt-4 flex flex-col gap-2">
            <Link
              href="/sign-in"
              className="w-full rounded-full bg-brand px-4 py-3.5 text-center font-semibold text-brand-contrast hover:bg-brand-strong"
            >
              {strings.auth.signInTitle}
            </Link>
            <p className="text-xs text-foreground-muted">{strings.auth.noPasswordNote}</p>
          </div>
        )}
      </div>

      <Link href="/chat" className="text-sm font-medium text-brand-ink underline">
        Back to the conversation
      </Link>
    </main>
  );
}

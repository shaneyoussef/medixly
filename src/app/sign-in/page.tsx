import { redirect } from "next/navigation";
import { AlternativeSignIn } from "@/components/auth/AlternativeSignIn";
import { AuthShell } from "@/components/auth/AuthShell";
import { IdentifierStep } from "@/components/auth/IdentifierStep";
import { PasskeySignIn } from "@/components/auth/PasskeySignIn";
import { requestSignInCodeAction } from "@/lib/auth/actions";
import { getViewer } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { safeRedirectPath } from "@/lib/auth/validation";
import { strings } from "@/lib/i18n/strings";

export const dynamic = "force-dynamic";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string; account?: string }>;
}) {
  const params = await searchParams;
  const next = safeRedirectPath(params.next);

  // A signed-in patient has no business on the sign-in screen.
  const viewer = await getViewer();
  if (viewer && !viewer.isGuest) redirect(next);
  // Some things need a real account (a vaccine booking): a guest upgrades and
  // keeps their chat; nobody is offered "continue as guest" for it.
  const accountRequired = params.account === "1";
  if (viewer?.isGuest && accountRequired) redirect(`/account/upgrade?next=${encodeURIComponent(next)}`);

  return (
    <AuthShell
      title={strings.auth.signInTitle}
      subtitle={strings.auth.signInSubtitle}
      configured={isSupabaseConfigured()}
      formError={params.error === "callback" ? strings.auth.errorCallback : undefined}
      footer={<p>{strings.auth.noPasswordNote}</p>}
    >
      <IdentifierStep action={requestSignInCodeAction} next={next} />
      <PasskeySignIn next={next} />
      <AlternativeSignIn next={next} showGuest={!viewer && !accountRequired} />
    </AuthShell>
  );
}

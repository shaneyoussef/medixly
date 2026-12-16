import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { CodeStep } from "@/components/auth/CodeStep";
import { restartSignInAction, verifySignInCodeAction } from "@/lib/auth/actions";
import { maskEmail, maskPhone } from "@/lib/auth/format";
import { readPendingPhone } from "@/lib/auth/pendingPhone";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { safeRedirectPath } from "@/lib/auth/validation";
import { strings } from "@/lib/i18n/strings";

export const dynamic = "force-dynamic";

export default async function SignInCodePage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const next = safeRedirectPath(params.next);

  // Arriving here without a code in flight means the attempt has expired.
  const pending = await readPendingPhone("signin");
  if (!pending) redirect("/sign-in");

  // Email sign-in is a link, not a code: there is nothing to type.
  if (pending.channel === "email") {
    return (
      <AuthShell
        title={strings.auth.linkSentTitle}
        subtitle={strings.auth.linkSentBody.replace("{email}", maskEmail(pending.value))}
        configured={isSupabaseConfigured()}
        footer={
          <form action={restartSignInAction}>
            <button type="submit" className="text-sm font-medium text-brand-ink underline">
              {strings.auth.linkSentBack}
            </button>
          </form>
        }
      >
        <span />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={strings.auth.codeTitle}
      subtitle={`${strings.auth.codeSubtitle} ${maskPhone(pending.value)}`}
      configured={isSupabaseConfigured()}
      footer={<p>{strings.auth.protectedNotice}</p>}
    >
      <CodeStep
        action={verifySignInCodeAction}
        changeNumberAction={restartSignInAction}
        next={next}
      />
    </AuthShell>
  );
}

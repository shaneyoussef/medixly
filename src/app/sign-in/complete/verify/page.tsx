import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { CodeStep } from "@/components/auth/CodeStep";
import { completePhoneAttachAction, restartPhoneAttachAction } from "@/lib/auth/actions";
import { maskPhone } from "@/lib/auth/format";
import { readPendingPhone } from "@/lib/auth/pendingPhone";
import { getViewer } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { safeRedirectPath } from "@/lib/auth/validation";
import { strings } from "@/lib/i18n/strings";

export const dynamic = "force-dynamic";

/** Second half of attaching a phone at profile completion: prove the number. */
export default async function CompleteVerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const next = safeRedirectPath(params.next);

  if (!isSupabaseConfigured()) redirect("/sign-in");

  const viewer = await getViewer();
  if (!viewer) redirect("/sign-in");
  if (viewer.isGuest) redirect("/account/upgrade");

  const pending = await readPendingPhone("attach");
  if (!pending || pending.channel !== "phone") redirect("/sign-in/complete");

  return (
    <AuthShell
      title={strings.complete.verifyPhoneTitle}
      subtitle={`${strings.auth.codeSubtitle} ${maskPhone(pending.value)}`}
      configured
      footer={<p>{strings.auth.protectedNotice}</p>}
    >
      <CodeStep
        action={completePhoneAttachAction}
        changeNumberAction={restartPhoneAttachAction}
        next={next}
        testId="submit-attach-code"
      />
    </AuthShell>
  );
}

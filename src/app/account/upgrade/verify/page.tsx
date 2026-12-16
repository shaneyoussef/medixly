import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { CodeStep } from "@/components/auth/CodeStep";
import { completeGuestUpgradeAction, restartGuestUpgradeAction } from "@/lib/auth/actions";
import { maskPhone } from "@/lib/auth/format";
import { readPendingPhone } from "@/lib/auth/pendingPhone";
import { getViewer } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { strings } from "@/lib/i18n/strings";
import { safeRedirectPath } from "@/lib/auth/validation";

export const dynamic = "force-dynamic";

export default async function UpgradeVerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const next = params.next ? safeRedirectPath(params.next) : undefined;
  const viewer = await getViewer();
  if (!viewer) redirect("/sign-in");
  if (!viewer.isGuest) redirect("/account");

  const pending = await readPendingPhone("upgrade");
  if (!pending || pending.channel !== "phone") redirect("/account/upgrade");

  return (
    <AuthShell
      title={strings.upgrade.verifyTitle}
      subtitle={`${strings.auth.codeSubtitle} ${maskPhone(pending.value)}`}
      configured={isSupabaseConfigured()}
      footer={
        <Link href="/account" className="font-medium text-brand-ink underline">
          Back to my account
        </Link>
      }
    >
      <CodeStep
        action={completeGuestUpgradeAction}
        changeNumberAction={restartGuestUpgradeAction}
        submitLabel={strings.upgrade.finishAction}
        next={next}
        testId="submit-upgrade-complete"
      />
      <p className="mt-4 text-xs text-foreground-muted">{strings.upgrade.whyVerify}</p>
    </AuthShell>
  );
}

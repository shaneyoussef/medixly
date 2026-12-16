import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { PhoneStep } from "@/components/auth/PhoneStep";
import { startGuestUpgradeAction } from "@/lib/auth/actions";
import { getViewer } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { strings } from "@/lib/i18n/strings";
import { safeRedirectPath } from "@/lib/auth/validation";

export const dynamic = "force-dynamic";

export default async function UpgradePage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const next = params.next ? safeRedirectPath(params.next) : undefined;
  const viewer = await getViewer();
  // Only a guest has anything to carry over.
  if (!viewer) redirect("/sign-in");
  if (!viewer.isGuest) redirect("/account");

  return (
    <AuthShell
      title={strings.upgrade.startTitle}
      subtitle={strings.upgrade.startSubtitle}
      configured={isSupabaseConfigured()}
      footer={
        <Link href="/account" className="font-medium text-brand-ink underline">
          Back to my account
        </Link>
      }
    >
      <PhoneStep action={startGuestUpgradeAction} next={next} testId="submit-upgrade-start" />
      <p className="mt-4 text-xs text-foreground-muted">{strings.upgrade.whyVerify}</p>
    </AuthShell>
  );
}

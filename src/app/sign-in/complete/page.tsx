import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { CompleteProfileForm } from "@/components/auth/CompleteProfileForm";
import { skipProfileCompletionAction } from "@/lib/auth/actions";
import { getViewer } from "@/lib/auth/session";
import { loadSavedDelivery } from "@/lib/profile/deliveryDetails";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { safeRedirectPath } from "@/lib/auth/validation";
import { strings } from "@/lib/i18n/strings";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function profileHasDateOfBirth(userId: string): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return false;
  const { data } = await supabase.from("patient_profile").select("date_of_birth").eq("id", userId).maybeSingle();
  return Boolean(data?.date_of_birth);
}

export const dynamic = "force-dynamic";

/**
 * Shown once, after a proven sign-in that left the profile short of a name or
 * a second way to reach the patient. Never part of the first screen.
 */
export default async function CompleteProfilePage({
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

  const saved = await loadSavedDelivery(viewer);
  const hasAddress = Boolean(saved?.address);
  const hasDateOfBirth = await profileHasDateOfBirth(viewer.id);

  // Nothing missing — this page has nothing to do.
  if (viewer.phone && viewer.email && viewer.fullName && hasAddress && hasDateOfBirth) redirect(next);

  return (
    <AuthShell
      title={strings.complete.title}
      subtitle={strings.complete.subtitle}
      configured
      footer={
        <form action={skipProfileCompletionAction}>
          <input type="hidden" name="next" value={next} />
          <button type="submit" className="text-sm font-medium text-brand-ink underline">
            {strings.complete.skip}
          </button>
        </form>
      }
    >
      <CompleteProfileForm
        next={next}
        needsPhone={!viewer.phone}
        needsEmail={!viewer.email}
        needsAddress={!hasAddress}
        needsDateOfBirth={!hasDateOfBirth}
        defaultName={viewer.fullName ?? ""}
      />
    </AuthShell>
  );
}

import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { safeRedirectPath } from "@/lib/auth/validation";
import { writeAuditEvent } from "@/lib/audit/log";

/**
 * Finishes a Google or Apple sign-in by exchanging the one-time code for a
 * session. The code is only ever read from the query string of a request that
 * the provider redirected here, and the destination is forced to be a path on
 * this site.
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = safeRedirectPath(url.searchParams.get("next"));

  if (!code) {
    return NextResponse.redirect(new URL("/sign-in?error=callback", url.origin));
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.redirect(new URL("/sign-in?error=callback", url.origin));
  }

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    await writeAuditEvent({
      actorRole: "anonymous",
      action: "auth.oauth_callback_failed",
      subjectTable: "auth.users",
      detail: { reason: "code_exchange_failed" },
    });
    return NextResponse.redirect(new URL("/sign-in?error=callback", url.origin));
  }

  // This callback serves Google and email magic links alike; label which.
  const provider =
    (data.user?.app_metadata as { provider?: string } | undefined)?.provider ?? "unknown";
  await writeAuditEvent({
    actorUserId: data.user?.id,
    actorRole: data.user?.is_anonymous ? "guest" : "patient",
    action: provider === "google" ? "auth.oauth_completed" : "auth.magic_link_completed",
    subjectTable: "auth.users",
    subjectId: data.user?.id ?? null,
    detail: { provider },
  });

  // A Google account arrives with a name and a verified email but no phone.
  // The number is how the pharmacy reaches the patient, so it is collected
  // immediately — once, right here.
  if (data.user && !data.user.phone) {
    return NextResponse.redirect(
      new URL(`/sign-in/complete?next=${encodeURIComponent(next)}`, url.origin),
    );
  }
  return NextResponse.redirect(new URL(next, url.origin));
}

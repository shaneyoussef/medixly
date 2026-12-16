import { redirect } from "next/navigation";
import { MfaEnrol } from "@/components/staff/MfaEnrol";
import { requireStaffSession } from "@/lib/staff/access";
import { readMfaState } from "@/lib/staff/mfa";

export const dynamic = "force-dynamic";

export default async function StaffSecurityPage() {
  const member = await requireStaffSession();
  const state = await readMfaState(member);

  // Already set up: nothing to do here, and the dashboard guard handles the
  // "signed in but not yet verified this session" case.
  if (state.hasVerifiedFactor) redirect("/staff");

  return (
    <>
      <div className="card rounded-[22px] px-4 py-5">
        <h1 className="display text-[32px] leading-[34px]">Turn on two-step login</h1>
        <p className="mt-1 text-sm text-foreground-muted">
          You can see every patient at the pharmacy, so a phone alone is not enough to get in.
          This takes about two minutes and you only do it once.
        </p>
        <div className="mt-5">
          <MfaEnrol />
        </div>
      </div>

      <p className="text-xs text-foreground-muted">
        Keep the authenticator app somewhere you will still have it if you lose this phone —
        most apps can back up to your own account. Without it, and without a second pharmacist,
        getting back in means proving who you are to Supabase directly.
      </p>
    </>
  );
}

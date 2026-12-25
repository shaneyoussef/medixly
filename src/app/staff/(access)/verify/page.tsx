import { redirect } from "next/navigation";
import { MfaChallenge } from "@/components/staff/MfaChallenge";
import { requireStaffSession } from "@/lib/staff/access";
import { readMfaState } from "@/lib/staff/mfa";

export const dynamic = "force-dynamic";

export default async function StaffVerifyPage() {
  const member = await requireStaffSession();
  const state = await readMfaState(member);

  if (!state.hasVerifiedFactor) redirect("/staff/security");
  if (state.currentLevel === "aal2") redirect("/staff");

  const factor = state.factors.find((candidate) => candidate.status === "verified");
  if (!factor) redirect("/staff/security");

  return (
    <>
      <div className="card px-4 py-5">
        <h1 className="display text-title">One more step</h1>
        <p className="mt-3 text-sm text-foreground-muted">
          Open your authenticator app and enter the code it is showing for Medixly.
        </p>
        <div className="mt-5">
          <MfaChallenge factorId={factor.id} />
        </div>
      </div>

      <p className="text-xs text-foreground-muted">
        Nobody from Medixly or the pharmacy will ever ask you to read this code out.
      </p>
    </>
  );
}

import { requireStaff } from "@/lib/staff/access";
import { readMfaState } from "@/lib/staff/mfa";
import { loadRetentionPolicy } from "@/lib/staff/retentionData";
import { RetentionSettings } from "@/components/staff/RetentionSettings";
import { RecoveryCodeSettings } from "@/components/staff/RecoveryCodeSettings";
import { isClinicalRole } from "@/lib/staff/access";

export const dynamic = "force-dynamic";

export default async function StaffSettingsPage() {
  const member = await requireStaff();
  const mfa = await readMfaState(member);
  const retention = await loadRetentionPolicy();

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="display text-title">Settings</h1>
        <p className="mt-3 text-sm text-foreground-muted">
          Your access, and the pharmacy&rsquo;s configuration.
        </p>
      </div>

      <section className="card px-6 py-6">
        <h2 className="display text-subhead">Two-step login</h2>

        {mfa.isDemo ? (
          <p className="mt-2 text-sm text-foreground-muted">
            Not available in the demo. Once the account service is connected, two-step login is
            required before the dashboard will open.
          </p>
        ) : mfa.hasVerifiedFactor ? (
          <>
            <p
              data-testid="mfa-on"
              className="eyebrow mt-2"
            >
              On
            </p>
            <ul className="mt-3 flex flex-col gap-1 text-sm text-foreground-muted">
              {mfa.factors
                .filter((factor) => factor.status === "verified")
                .map((factor) => (
                  <li key={factor.id}>{factor.friendlyName}</li>
                ))}
            </ul>
            <p className="mt-3 text-xs text-foreground-muted">
              Removing your only authenticator would lock the dashboard behind a Supabase support
              request, so it is deliberately not a button here. Ask me when you need it changed.
            </p>
          </>
        ) : (
          <p className="mt-2 text-sm text-foreground-muted">Not set up yet.</p>
        )}
      </section>

      {isClinicalRole(member.role) && (
        <section className="card px-6 py-6">
          <h2 className="display text-subhead">Recovery code</h2>
          <p className="mt-1 text-sm text-foreground-muted">
            Opens sealed patient messages and requests on a new device if this one is lost or reset.
          </p>
          <RecoveryCodeSettings staffUserId={member.isDemo ? null : member.userId} />
        </section>
      )}

      <section className="card px-6 py-6">
        <h2 className="display text-subhead">Record retention</h2>
        <p className="mt-1 text-sm text-foreground-muted">
          Chat and request details are deleted automatically after these periods, every night.
          Document anything clinically relevant in your pharmacy system before then. A records
          hold on a patient stops deletion for that patient.
        </p>
        <RetentionSettings policy={retention} canEdit={member.role === "pharmacist"} />
      </section>

      <section className="card px-6 py-6">
        <h2 className="display text-subhead">Pharmacy configuration</h2>
        <p className="mt-2 text-sm text-foreground-muted">
          Opening hours, services offered, and staff accounts.
        </p>
        <p className="mt-3 w-fit note px-3 py-2 text-xs">
          Not built yet. Nothing is hidden behind this screen.
        </p>
      </section>
    </div>
  );
}

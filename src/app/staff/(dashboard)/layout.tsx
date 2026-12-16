import type { ReactNode } from "react";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { Logo } from "@/components/ui/Logo";
import { StaffKeyGuard } from "@/components/staff/StaffKeyGuard";
import { StaffNav } from "@/components/staff/StaffNav";
import { signOutAction } from "@/lib/auth/actions";
import { isClinicalRole, requireStaff } from "@/lib/staff/access";
import { countQueue, loadQueue } from "@/lib/staff/queue";

export const dynamic = "force-dynamic";

export default async function StaffLayout({ children }: { children: ReactNode }) {
  const member = await requireStaff();
  const clinical = isClinicalRole(member.role);
  const counts = clinical ? countQueue(await loadQueue(member), member.userId) : null;

  return (
    <div className="min-h-[100dvh] bg-background">
      <header className="header-glass staff-bar sticky top-0 z-30">
        <div className="mx-auto flex max-w-[80rem] items-center gap-3 px-4 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))]">
          <Link href="/staff" className="flex items-center gap-2" aria-label="Medixly dashboard">
            <Logo />
          </Link>
          <span className="glass-chip rounded-full px-2.5 py-1 text-xs font-semibold text-foreground-muted">
            Pharmacy
          </span>

          <div className="glass-chip ml-auto flex h-11 items-center gap-1 rounded-full py-1 pr-1 pl-4">
            <span className="hidden truncate text-sm text-foreground-soft sm:inline">
              {member.displayName}
              <span className="text-foreground-muted">
                {" "}
                · {member.role === "config_admin" ? "Settings only" : member.role === "pharmacist" ? "R.Ph" : member.role}
              </span>
            </span>
            <form action={signOutAction}>
              <button
                type="submit"
                className="press h-9 rounded-full px-3.5 text-sm font-semibold hover:bg-foreground/5"
              >
                Sign out
              </button>
            </form>
          </div>
        </div>

        {member.isDemo && (
          <p
            role="note"
            data-testid="staff-demo-banner"
            className="flex items-start gap-2 bg-warning-soft px-4 py-2 text-xs text-warning"
          >
            <Icon name="alert" className="mt-0.5 size-3.5 shrink-0" />
            Demo dashboard. These patients and requests are invented, nothing can be changed, and
            no real pharmacy data is connected.
          </p>
        )}
        {!member.isDemo && clinical && <StaffKeyGuard staffUserId={member.userId} />}
      </header>

      <div className="mx-auto flex max-w-[80rem] flex-col gap-5 px-4 py-5 lg:flex-row">
        <aside className="lg:sticky lg:top-24 lg:w-60 lg:shrink-0 lg:self-start">
          <StaffNav openCount={counts?.open ?? 0} clinical={clinical} />
        </aside>
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}

import type { ReactNode } from "react";
import { Logo } from "@/components/ui/Logo";
import { signOutAction } from "@/lib/auth/actions";

/**
 * The two second-factor screens deliberately have no dashboard navigation.
 * There is nothing to browse until the second factor is done.
 */
export default function StaffAccessLayout({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col gap-4 px-4 py-6">
      <div className="flex items-center justify-between gap-3">
        <Logo />
        <form action={signOutAction}>
          <button
            type="submit"
            className="rounded-full border border-line px-3 py-1.5 text-sm font-semibold hover:bg-surface-muted"
          >
            Sign out
          </button>
        </form>
      </div>
      {children}
    </main>
  );
}

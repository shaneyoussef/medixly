import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/ui/Logo";
import { RequestHistoryList } from "@/components/requests/RequestHistoryList";
import { getViewer } from "@/lib/auth/session";
import { loadMyRequests } from "@/lib/requests/loadMine";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My requests · Medixly" };

export default async function ActivityPage() {
  const viewer = await getViewer();
  const supabase = viewer ? await createSupabaseServerClient() : null;
  const requests = supabase ? await loadMyRequests(supabase) : [];

  return (
    <main className="mx-auto flex min-h-[100dvh] w-full max-w-2xl flex-col gap-4 px-4 py-6">
      <Link href="/chat" className="inline-flex w-fit items-center gap-2" aria-label="Back to Medixly">
        <Logo />
      </Link>

      <div className="card flex flex-col gap-3 rounded-[22px] px-4 py-5">
        <h1 className="px-1 display text-[32px] leading-[34px]">My requests</h1>
        {viewer ? (
          <RequestHistoryList requests={requests} />
        ) : (
          <p className="px-1 text-sm text-foreground-muted">
            Sign in, or continue as a guest, to see the requests you send to the pharmacy.{" "}
            <Link href="/sign-in" className="font-medium text-brand-ink underline">
              Sign in
            </Link>
          </p>
        )}
        <p className="px-1 text-xs text-foreground-muted">
          Requests are kept for the period on the{" "}
          <Link href="/privacy" className="underline">
            Privacy
          </Link>{" "}
          page.
        </p>
      </div>

      <Link href="/chat" className="text-sm font-medium text-brand-ink underline">
        Back to the conversation
      </Link>
    </main>
  );
}

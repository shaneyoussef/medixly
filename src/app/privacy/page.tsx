import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/ui/Logo";
import { getViewer } from "@/lib/auth/session";
import { SYNTHETIC_PHARMACY } from "@/lib/fixtures/synthetic";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Privacy · Medixly" };

function period(days: number): string {
  if (days % 365 === 0) {
    const years = days / 365;
    return years === 1 ? "12 months" : `${years} years`;
  }
  if (days % 30 === 0) return `${days / 30} months`;
  return `${days} days`;
}

/** The pharmacy's periods for this patient, or the defaults when there is no session. */
async function loadPeriods(): Promise<{ chatDays: number; requestDays: number }> {
  const fallback = { chatDays: 365, requestDays: 365 };
  const viewer = await getViewer();
  if (!viewer) return fallback;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return fallback;
  const { data } = await supabase.rpc("patient_retention_policy");
  const row = (data as { chat_days: number; closed_request_days: number }[] | null)?.[0];
  return row ? { chatDays: row.chat_days, requestDays: row.closed_request_days } : fallback;
}

export default async function PrivacyPage() {
  const { chatDays, requestDays } = await loadPeriods();

  return (
    <main className="mx-auto flex min-h-[100dvh] w-full max-w-2xl flex-col gap-4 px-4 py-6">
      <Link href="/chat" className="inline-flex w-fit items-center gap-2" aria-label="Back to Medixly">
        <Logo />
      </Link>

      <div className="card flex flex-col gap-4 rounded-[22px] px-5 py-5 text-[15px] leading-6">
        <h1 className="display text-[32px] leading-[34px]">Your privacy</h1>

        <section>
          <h2 className="font-semibold">Who can read your messages</h2>
          <p className="text-foreground-soft">
            Your messages and the details you send in a request are encrypted on your device before
            they leave it. Only your pharmacy can open them. Medixly stores them encrypted and cannot
            read them.
          </p>
        </section>

        <section data-testid="privacy-retention">
          <h2 className="font-semibold">How long we keep them</h2>
          <ul className="mt-1 list-disc pl-5 text-foreground-soft">
            <li>Chat messages are deleted automatically {period(chatDays)} after they are sent.</li>
            <li>
              The details of a request are deleted {period(requestDays)} after the request is
              completed, refused or cancelled.
            </li>
            <li>A guest session that never sent anything is removed after 30 days.</li>
          </ul>
          <p className="mt-2 text-foreground-soft">
            Your pharmacy keeps the clinical information it needs in its own pharmacy records, as
            its professional rules require. If you have asked to see your records, or made a
            complaint, nothing is deleted until that is resolved.
          </p>
        </section>

        <section>
          <h2 className="font-semibold">Clearing your chat</h2>
          <p className="text-foreground-soft">
            <strong className="font-semibold">Menu → Clear chat</strong> removes earlier messages from
            your screen. It does not delete the pharmacy&rsquo;s copy, which is part of its records
            until the period above ends.
          </p>
        </section>

        <section>
          <h2 className="font-semibold">Your rights</h2>
          <p className="text-foreground-soft">
            You can ask {SYNTHETIC_PHARMACY.name} to see the personal health information it holds
            about you, to correct it, or to explain how it is used. Call{" "}
            <a href={`tel:${SYNTHETIC_PHARMACY.phone}`} className="font-medium text-brand-ink underline">
              {SYNTHETIC_PHARMACY.phone}
            </a>
            . You can also contact the Information and Privacy Commissioner of Ontario.
          </p>
        </section>
      </div>

      <Link href="/chat" className="text-sm font-medium text-brand-ink underline">
        Back to the conversation
      </Link>
    </main>
  );
}

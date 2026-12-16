import Link from "next/link";

const EXPLANATION: Record<string, string> = {
  Patients: "Patient records, with every staff view of a record recorded.",
  Orders: "Shop orders and their fulfilment, once the shop is connected.",
  Vaccines: "Stock, clinic days, vial groups and the waitlist.",
  Video: "Appointments and the waiting room.",
  Settings: "Staff accounts, roles, opening hours and service configuration.",
};

/** Honest stub: it says what will be here and never implies data exists. */
export function StaffPlaceholder({ title }: { title: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-line bg-surface px-4 py-8 text-center">
      <h1 className="display text-[26px] leading-[28px]">{title}</h1>
      <p className="mx-auto mt-2 max-w-sm text-sm text-foreground-muted">{EXPLANATION[title]}</p>
      <p className="mx-auto mt-3 max-w-sm rounded-xl bg-warning-soft px-3 py-2 text-xs text-warning">
        Not built yet. Nothing is hidden behind this screen — there is no data here to show.
      </p>
      <Link href="/staff" className="mt-4 inline-block text-sm font-medium text-brand-ink underline">
        Back to the overview
      </Link>
    </div>
  );
}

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
    <div className="flex flex-col items-start">
      <h1 className="display text-title">{title}</h1>
      <p className="mt-2 text-sm text-foreground-muted">{EXPLANATION[title]}</p>
      <p className="mt-4 note px-3 py-2 text-xs">
        Not built yet. Nothing is hidden behind this screen — there is no data here to show.
      </p>
      <Link href="/staff" className="mt-4 text-sm underline underline-offset-4">
        Back to the overview
      </Link>
    </div>
  );
}

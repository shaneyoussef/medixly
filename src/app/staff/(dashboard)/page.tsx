import Link from "next/link";
import { RequestRow } from "@/components/staff/RequestRow";
import { isClinicalRole, requireStaff } from "@/lib/staff/access";
import { countClinicalStaff, countQueue, loadQueue } from "@/lib/staff/queue";
import { isOverdue, isOpen } from "@/lib/requests/status";

export const dynamic = "force-dynamic";

function Tile({
  label,
  value,
  href,
  tone = "plain",
}: {
  label: string;
  value: number;
  href: string;
  tone?: "plain" | "alert";
}) {
  return (
    <Link
      href={href}
      data-testid={`tile-${label.toLowerCase().replace(/\s+/g, "-")}`}
      className={`rounded-2xl border px-4 py-3 transition-colors ${
        tone === "alert" && value > 0
          ? "border-danger/40 bg-danger-soft hover:bg-danger-soft/70"
          : "border-line bg-surface hover:bg-surface-muted"
      }`}
    >
      <span
        className={`block text-2xl font-semibold tabular-nums ${
          tone === "alert" && value > 0 ? "text-danger" : "text-foreground"
        }`}
      >
        {value}
      </span>
      <span className="block text-sm text-foreground-muted">{label}</span>
    </Link>
  );
}

export default async function StaffOverviewPage() {
  const member = await requireStaff();

  if (!isClinicalRole(member.role)) {
    return (
      <div className="card rounded-[22px] px-4 py-5">
        <h1 className="display text-[26px] leading-[28px]">Settings access only</h1>
        <p className="mt-2 text-sm text-foreground-muted">
          Your account manages configuration. It cannot open patient records or requests.
        </p>
      </div>
    );
  }

  const now = new Date();
  const [requests, staffCount] = await Promise.all([
    loadQueue(member),
    countClinicalStaff(member),
  ]);
  const counts = countQueue(requests, member.userId, now);
  // With one pharmacist every request is yours, so dividing the queue by who
  // owns it says nothing. Show the shape of the work instead.
  const solo = staffCount <= 1;

  const needsAttention = requests
    .filter((request) => isOpen(request.status))
    .sort((a, b) => {
      const aLate = isOverdue(a, now) ? 0 : 1;
      const bLate = isOverdue(b, now) ? 0 : 1;
      if (aLate !== bLate) return aLate - bLate;
      return a.submittedAt.localeCompare(b.submittedAt);
    })
    .slice(0, 5);

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="display text-[32px] leading-[34px]">Today at the pharmacy</h1>
        <p className="mt-1 text-sm text-foreground-muted">
          {counts.open === 0
            ? "Nothing is waiting. The queue is clear."
            : `${counts.open} request${counts.open === 1 ? "" : "s"} still open.`}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile label="Late" value={counts.overdue} href="/staff/inbox?filter=open" tone="alert" />
        {solo ? (
          <>
            <Tile label="New" value={counts.newRequests} href="/staff/inbox?filter=new" />
            <Tile
              label="In progress"
              value={counts.inProgress}
              href="/staff/inbox?filter=in_progress"
            />
          </>
        ) : (
          <>
            <Tile
              label="Unassigned"
              value={counts.unassigned}
              href="/staff/inbox?filter=unassigned"
            />
            <Tile label="Mine" value={counts.mine} href="/staff/inbox?filter=mine" />
          </>
        )}
        <Tile
          label="Waiting on patient"
          value={counts.waitingOnPatient}
          href="/staff/inbox?filter=waiting_on_patient"
        />
      </div>

      <section className="card rounded-[22px]">
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <h2 className="text-sm font-semibold">Deal with these first</h2>
          <Link href="/staff/inbox" className="text-sm font-medium text-brand-ink underline">
            All requests
          </Link>
        </div>

        {needsAttention.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-foreground-muted">
            Nothing open. Anything new will appear here.
          </p>
        ) : (
          <ul className="[&>li:last-child>a]:border-b-0">
            {needsAttention.map((request) => (
              <RequestRow key={request.id} request={request} now={now} showAssignee={!solo} />
            ))}
          </ul>
        )}
      </section>

      <p className="text-xs text-foreground-muted">
        A request counts as late after 4 hours of waiting on the pharmacy. Time spent waiting on a
        patient never counts against you.
      </p>

      <p className="text-xs text-foreground-muted" data-testid="retention-reminder">
        Chat messages and request details are deleted automatically under the pharmacy&rsquo;s
        retention policy (Settings). Copy anything clinically relevant into your pharmacy system.
      </p>

      {requests.length === 0 && (
        <p className="text-xs text-foreground-muted">
          No requests exist yet because no patient service has been built to create them.
        </p>
      )}
    </div>
  );
}

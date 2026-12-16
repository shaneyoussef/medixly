import Link from "next/link";
import { RequestRow } from "@/components/staff/RequestRow";
import { requireClinicalStaff } from "@/lib/staff/access";
import {
  applyFilter,
  countClinicalStaff,
  isQueueFilter,
  loadQueue,
  queueFilters,
} from "@/lib/staff/queue";

export const dynamic = "force-dynamic";

export default async function StaffInboxPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const member = await requireClinicalStaff();
  const params = await searchParams;
  const filter = isQueueFilter(params.filter) ? params.filter : "open";

  const now = new Date();
  const [all, staffCount] = await Promise.all([loadQueue(member), countClinicalStaff(member)]);
  const solo = staffCount <= 1;
  const shown = applyFilter(all, filter, member.userId);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="display text-[32px] leading-[34px]">Requests</h1>
        <p className="mt-1 text-sm text-foreground-muted">
          Oldest first, so nobody is left waiting because their request scrolled away.
        </p>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter requests">
        {queueFilters(solo).map((option) => {
          const active = option.id === filter;
          const count = applyFilter(all, option.id, member.userId).length;
          return (
            <Link
              key={option.id}
              href={`/staff/inbox?filter=${option.id}`}
              aria-current={active ? "true" : undefined}
              data-testid={`filter-${option.id}`}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-sm font-semibold transition-colors ${
                active
                  ? "border-brand bg-brand text-brand-contrast"
                  : "border-line bg-surface text-foreground-muted hover:bg-surface-muted"
              }`}
            >
              {option.label}
              <span className="ml-1.5 tabular-nums opacity-80">{count}</span>
            </Link>
          );
        })}
      </div>

      <section className="card rounded-[22px]">
        {shown.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-foreground-muted" data-testid="queue-empty">
            Nothing here.
          </p>
        ) : (
          <ul className="[&>li:last-child>a]:border-b-0">
            {shown.map((request) => (
              <RequestRow key={request.id} request={request} now={now} showAssignee={!solo} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

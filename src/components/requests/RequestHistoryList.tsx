import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { groupRequestsByDate, PATIENT_STATUS_LABEL, type PatientRequest } from "@/lib/requests/history";
import { getService } from "@/lib/services/registry";

function timeOf(iso: string): string {
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(
    new Date(iso),
  );
}

/** The patient's own requests, newest first, under Today / This week / Earlier. */
export function RequestHistoryList({
  requests,
  onNavigate,
  compact = false,
}: {
  requests: readonly PatientRequest[];
  onNavigate?: () => void;
  compact?: boolean;
}) {
  const groups = groupRequestsByDate(requests);
  if (groups.length === 0) {
    return <p className="px-1 text-sm text-foreground-muted">No requests yet. Tap + in the chat to start one.</p>;
  }

  return (
    <div className="flex flex-col gap-3" data-testid="request-history">
      {groups.map((group) => (
        <section key={group.label}>
          <h3 className="px-1 pb-1 text-[12px] font-semibold uppercase tracking-wide text-foreground-muted">
            {group.label}
          </h3>
          <ul className="flex flex-col gap-0.5">
            {group.requests.map((request) => {
              const service = getService(request.serviceId);
              return (
                <li key={request.id}>
                  <Link
                    href={`/activity#${request.reference}`}
                    id={compact ? undefined : request.reference}
                    onClick={onNavigate}
                    className="flex items-center gap-3 rounded-2xl px-2 py-2 hover:bg-foreground/5"
                  >
                    <span className="glass-rim inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand-ink">
                      <Icon name={service.icon} className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium">{service.label}</span>
                      <span className="block truncate text-[12px] text-foreground-muted">
                        {PATIENT_STATUS_LABEL[request.status]} · {request.reference}
                        {!compact && <> · {timeOf(request.submittedAt)}</>}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

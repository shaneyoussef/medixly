import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { getService } from "@/lib/services/registry";
import { isOverdue, type ServiceRequestSummary } from "@/lib/requests/status";
import { StatusPill } from "./StatusPill";

function age(iso: string, now: Date): string {
  const minutes = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 60000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h`;
  return `${Math.round(hours / 24)} d`;
}

export function RequestRow({
  request,
  now,
  showAssignee = true,
}: {
  request: ServiceRequestSummary;
  now: Date;
  showAssignee?: boolean;
}) {
  const service = getService(request.serviceId);
  const late = isOverdue(request, now);

  return (
    <li>
      <Link
        href={`/staff/inbox/${request.id}`}
        data-testid={`request-${request.reference}`}
        className="flex items-start gap-3 border-b border-line px-4 py-3 transition-colors hover:bg-brand-soft/50"
      >
        <span className="glass-rim mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-muted text-brand-ink">
          <Icon name={service.icon} className="size-4" />
        </span>

        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-medium">{request.patientName}</span>
            <span className="font-mono text-xs text-foreground-muted tabular-nums">
              {request.reference}
            </span>
            <StatusPill status={request.status} />
            {late && (
              <span
                data-testid="overdue-flag"
                className="inline-flex items-center gap-1 rounded-full bg-danger-soft px-2 py-0.5 text-[11px] font-semibold text-danger"
              >
                <Icon name="alert" className="size-3" />
                Late
              </span>
            )}
          </span>
          <span className="mt-0.5 block truncate text-sm text-foreground-muted">
            {service.label}
            {request.summary ? ` · ${request.summary}` : ""}
          </span>
        </span>

        <span className="shrink-0 text-right text-xs text-foreground-muted">
          <span className="block tabular-nums">{age(request.submittedAt, now)}</span>
          {showAssignee && <span className="block">{request.assigneeName ?? "Unassigned"}</span>}
        </span>
      </Link>
    </li>
  );
}

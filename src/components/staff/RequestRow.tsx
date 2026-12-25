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
        className="flex items-start gap-4 border-b border-line px-2 py-4 transition-colors hover:bg-surface-muted"
      >
        <span className="mt-0.5 inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-panel text-brand-ink">
          <Icon name={service.icon} className="size-5" />
        </span>

        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-base font-bold">{request.patientName}</span>
            <span className="font-mono text-xs text-foreground-muted tabular-nums">
              {request.reference}
            </span>
            <StatusPill status={request.status} />
            {late && (
              <span
                data-testid="overdue-flag"
                className="inline-flex items-center gap-1 rounded-full bg-highlight px-2.5 py-0.5 text-xs font-semibold text-highlight-ink"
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

import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { StatusPill } from "@/components/staff/StatusPill";
import { TransitionForm } from "@/components/staff/TransitionForm";
import { SealedDetails } from "@/components/staff/SealedDetails";
import { RecordsHoldPanel } from "@/components/staff/RecordsHoldPanel";
import { loadActiveHold } from "@/lib/staff/retentionData";
import { requireClinicalStaff } from "@/lib/staff/access";
import { countClinicalStaff, loadRequestDetail } from "@/lib/staff/queue";
import { getService } from "@/lib/services/registry";
import { STATUS_PRESENTATION, isOverdue } from "@/lib/requests/status";

export const dynamic = "force-dynamic";

function when(iso: string): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

export default async function StaffRequestPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const member = await requireClinicalStaff();
  const { id } = await params;

  // A request at another pharmacy reads as missing, not as forbidden.
  const [detail, staffCount] = await Promise.all([
    loadRequestDetail(member, id),
    countClinicalStaff(member),
  ]);
  if (!detail) notFound();
  const solo = staffCount <= 1;

  const { request, events, sealed } = detail;
  const hold = await loadActiveHold(request.patientId);
  const service = getService(request.serviceId);
  const late = isOverdue(request);

  return (
    <div className="flex flex-col gap-4">
      <Link href="/staff/inbox" className="flex w-fit items-center gap-1 text-sm text-brand-ink">
        <Icon name="chevron" className="size-4 rotate-180" />
        Back to requests
      </Link>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex flex-col gap-4">
          <header className="card rounded-[22px] px-4 py-4">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="display text-[26px] leading-[28px]">{service.label}</h1>
              <StatusPill status={request.status} />
              {late && (
                <span className="inline-flex items-center gap-1 rounded-full bg-danger-soft px-2 py-0.5 text-[11px] font-semibold text-danger">
                  <Icon name="alert" className="size-3" />
                  Late
                </span>
              )}
            </div>
            <p className="mt-1 font-mono text-xs text-foreground-muted tabular-nums">
              {request.reference} · submitted {when(request.submittedAt)}
            </p>
            {request.summary && <p className="mt-2 text-sm">{request.summary}</p>}
          </header>

          <SealedDetails
            staffUserId={member.isDemo ? null : member.userId}
            patientId={request.patientId}
            sealed={sealed}
          />

          <section className="card rounded-[22px] px-4 py-4">
            <h2 className="text-sm font-semibold">What happens next</h2>
            <p className="mb-3 mt-1 text-sm text-foreground-muted">
              Process the request in your pharmacy software first, then record it here.
            </p>
            <TransitionForm
              requestId={request.id}
              status={request.status}
              staffUserId={member.isDemo ? null : member.userId}
              displayName={member.displayName}
              patientId={request.patientId}
              context={`${service.label.toLowerCase()} request ${request.reference}`}
            />
          </section>

          <section className="card rounded-[22px]">
            <h2 className="border-b border-line px-4 py-3 text-sm font-semibold">History</h2>
            <ol className="px-4 py-3">
              {events.map((event) => (
                <li key={event.id} className="flex gap-3 border-l-2 border-line py-2 pl-4 last:pb-0">
                  <div className="min-w-0">
                    <p className="text-sm">
                      <span className="font-medium">
                        {STATUS_PRESENTATION[event.toStatus].label}
                      </span>{" "}
                      <span className="text-foreground-muted">
                        by {event.actorName ?? (event.actorKind === "patient" ? "the patient" : "staff")}
                      </span>
                    </p>
                    {event.noteSent ? (
                      <p className="mt-1 flex items-center gap-1.5 rounded-xl bg-surface-muted px-3 py-2 text-sm">
                        <Icon name="lock" className="size-3.5 shrink-0" />
                        Note sent to the patient&rsquo;s chat, end-to-end encrypted.
                      </p>
                    ) : (
                      event.note && (
                        <p className="mt-1 rounded-xl bg-surface-muted px-3 py-2 text-sm">{event.note}</p>
                      )
                    )}
                    <p className="mt-0.5 text-xs text-foreground-muted">{when(event.occurredAt)}</p>
                  </div>
                </li>
              ))}
            </ol>
            <p className="border-t border-line px-4 py-2 text-xs text-foreground-muted">
              History is append-only. A correction is a new entry, never an edit.
            </p>
          </section>
        </div>

        <aside className="flex flex-col gap-4">
          <section className="card rounded-[22px] px-4 py-4">
            <h2 className="text-sm font-semibold">Patient</h2>
            <p className="mt-2 font-medium">{request.patientName}</p>
            <p className="mt-3 text-xs text-foreground-muted">
              Only the details this request needs are shown. Opening a full record is a separate,
              recorded action.
            </p>
          </section>

          <RecordsHoldPanel patientId={request.patientId} requestId={request.id} hold={hold} />

          {!solo && (
            <section className="card rounded-[22px] px-4 py-4">
              <h2 className="text-sm font-semibold">Assigned to</h2>
              <p className="mt-2 text-sm">
                {request.assigneeName ?? (
                  <span className="text-foreground-muted">Nobody yet</span>
                )}
              </p>
              <p className="mt-3 text-xs text-foreground-muted">
                Starting work on a request assigns it to you, unless a colleague already holds it.
              </p>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

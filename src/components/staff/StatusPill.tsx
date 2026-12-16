import { STATUS_PRESENTATION, type RequestStatus } from "@/lib/requests/status";

const TONE_CLASS: Record<string, string> = {
  waiting: "bg-brand-soft text-brand-ink",
  active: "bg-warning-soft text-warning",
  patient: "bg-surface-muted text-foreground-muted",
  done: "bg-accent-soft text-accent",
  stopped: "bg-danger-soft text-danger",
};

/** State is carried by shape and colour, not colour alone. */
export function StatusPill({ status }: { status: RequestStatus }) {
  const presentation = STATUS_PRESENTATION[status];
  return (
    <span
      data-status={status}
      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE_CLASS[presentation.tone]}`}
    >
      {presentation.label}
    </span>
  );
}

import { STATUS_PRESENTATION, type RequestStatus } from "@/lib/requests/status";

const TONE_CLASS: Record<string, string> = {
  waiting: "bg-foreground text-background",
  active: "bg-surface text-foreground shadow-[inset_0_0_0_2px_var(--foreground)]",
  patient: "bg-surface-muted text-foreground",
  done: "bg-surface-muted text-foreground",
  stopped: "bg-surface text-foreground-muted shadow-[inset_0_0_0_1px_var(--border-strong)]",
};

/** State is carried by shape and colour, not colour alone. */
export function StatusPill({ status }: { status: RequestStatus }) {
  const presentation = STATUS_PRESENTATION[status];
  return (
    <span
      data-status={status}
      className={`inline-flex shrink-0 items-center rounded-full px-3 py-0.5 text-xs font-semibold ${TONE_CLASS[presentation.tone]}`}
    >
      {presentation.label}
    </span>
  );
}

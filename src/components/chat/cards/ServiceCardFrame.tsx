"use client";

import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { strings } from "@/lib/i18n/strings";
import { getService, type ServiceId } from "@/lib/services/registry";
import { useCardSubmission } from "./submission";

export type CardPhase = "input" | "review" | "status";
export type CardProgress = "open" | "completed" | "submitted";

/**
 * Shared frame for every service card.
 *
 * `input` and `review` are patient-only phases: the pharmacy sees nothing
 * until an explicit Submit. `status` reflects authoritative request state
 * once a submission exists.
 */
export function ServiceCardFrame({
  serviceId,
  phase,
  progress: progressProp,
  statusLabel,
  devPreview = false,
  showDraftWarning = true,
  testId,
  active = false,
  stepKey,
  reveal = false,
  onDiscard,
  children,
  actions,
}: {
  serviceId: ServiceId;
  phase: CardPhase;
  /** Finished steps say Completed. The last Submit says Submitted. */
  progress?: CardProgress;
  statusLabel?: string;
  devPreview?: boolean;
  showDraftWarning?: boolean;
  testId?: string;
  /** The card the patient is filling. The conversation centers this one. */
  active?: boolean;
  /** A step inside one card (e.g. the vaccine card's choose → day → details); a change brings it back into view. */
  stepKey?: string;
  /** An outcome the patient must see (a result or a "see your doctor"); brought into view when it appears. */
  reveal?: boolean;
  onDiscard?: () => void;
  children: ReactNode;
  actions?: ReactNode;
}) {
  const service = getService(serviceId);
  const submission = useCardSubmission();
  const progress = progressProp ?? (phase === "status" ? "submitted" : "open");
  // "Submitted" is only said once the pharmacy really has the request.
  const submittedLabel =
    !submission || submission.state === "sent"
      ? strings.card.submittedBadge
      : submission.state === "failed"
        ? strings.card.notSentBadge
        : strings.card.sendingBadge;
  const badge =
    progress === "submitted"
      ? submittedLabel
      : progress === "completed"
        ? strings.card.completedBadge
        : strings.card.notSubmittedBadge;

  return (
    <article
      data-testid={testId ?? `service-card-${serviceId}`}
      data-fill-card={active ? "true" : undefined}
      data-fill-step={active ? stepKey : undefined}
      data-reveal={reveal ? "true" : undefined}
      data-phase={phase}
      data-progress={progress}
      aria-label={service.label}
      className="card rounded-[26px] p-5"
    >
      <header className="flex items-center gap-2.5">
        <span className="glass-rim inline-flex size-[26px] shrink-0 items-center justify-center rounded-full text-brand-ink">
          <Icon name={service.icon} className="size-[13px]" />
        </span>
        <h3 className="eyebrow mr-auto min-w-0 truncate">{service.label}</h3>
        <span
          data-testid={
            progress === "submitted"
              ? "submitted-badge"
              : progress === "completed"
                ? "completed-badge"
                : "not-submitted-badge"
          }
          className={
            progress === "open"
              ? "shrink-0 rounded-full border border-line px-2.5 py-0.5 text-[11px] font-medium text-foreground-muted"
              : "shrink-0 rounded-full bg-brand px-2 py-0.5 text-[10px] font-semibold text-brand-contrast"
          }
        >
          {badge}
        </span>
      </header>

      {(statusLabel || devPreview) && (
        <p className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
          {statusLabel && (
            <span className="rounded-full bg-brand-soft px-3 py-1 font-semibold">{statusLabel}</span>
          )}
          {devPreview && (
            <span className="rounded-full border border-line-strong px-3 py-1 font-semibold">
              {strings.card.devOnlyBadge}
            </span>
          )}
        </p>
      )}

      <div className="mt-3.5 text-[15px]">{children}</div>

      {progress === "open" && showDraftWarning && (
        <p className="mt-3.5 flex items-start gap-2.5 text-[12px] leading-4 text-foreground-muted">
          <Icon name="lock" className="size-[15px] shrink-0" />
          {strings.card.draftWarning}
        </p>
      )}

      {actions && <div className="mt-3.5 flex flex-wrap gap-2">{actions}</div>}

      {onDiscard && (
        <div className="mt-2 flex justify-end">
          <button
            type="button"
            onClick={onDiscard}
            className="rounded-full px-2 py-1.5 text-[12px] font-semibold text-foreground-muted underline-offset-4 hover:text-foreground hover:underline"
          >
            {strings.card.discard}
          </button>
        </div>
      )}
    </article>
  );
}

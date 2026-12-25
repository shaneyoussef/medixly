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
      className="card px-5 py-6"
    >
      <header className="flex items-center gap-2.5">
        <h3 className="eyebrow mr-auto min-w-0">
          <Icon name={service.icon} className="size-[18px] shrink-0" />
          <span className="truncate">{service.label}</span>
        </h3>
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
              ? "shrink-0 text-xs text-foreground-muted"
              : "shrink-0 text-xs font-bold text-foreground"
          }
        >
          {badge}
        </span>
      </header>

      {(statusLabel || devPreview) && (
        <p className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
          {statusLabel && (
            <span className="rounded-full bg-surface px-3 py-1 font-semibold">{statusLabel}</span>
          )}
          {devPreview && (
            <span className="rounded-full border border-line-strong px-3 py-1 font-semibold">
              {strings.card.devOnlyBadge}
            </span>
          )}
        </p>
      )}

      <div className="mt-5 text-sm">{children}</div>

      {progress === "open" && showDraftWarning && (
        <p className="mt-3.5 flex items-start gap-2.5 text-xs text-foreground-muted">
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
            className="min-h-11 rounded-full px-2 py-1.5 text-xs font-semibold text-foreground-muted underline-offset-4 hover:text-foreground hover:underline"
          >
            {strings.card.discard}
          </button>
        </div>
      )}
    </article>
  );
}

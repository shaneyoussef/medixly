"use client";

import Link from "next/link";
import { createContext, useContext } from "react";
import { Icon } from "@/components/ui/Icon";
import type { RequestSubmission } from "@/lib/chat/state";
import { strings } from "@/lib/i18n/strings";

/**
 * The real submission of the card being rendered. The card's own steps only
 * know the patient finished them; this says whether the pharmacy got it.
 */
export const CardSubmissionContext = createContext<RequestSubmission | null>(null);

export function useCardSubmission(): RequestSubmission | null {
  return useContext(CardSubmissionContext);
}

/** The line under a finished card: sending, sent with its reference, or not sent. */
export function SubmissionStatus({
  submission,
  onRetry,
}: {
  submission: RequestSubmission;
  onRetry: () => void;
}) {
  if (submission.state === "sent") {
    return (
      <p
        role="status"
        data-testid="submission-sent"
        className="flex items-center justify-end gap-1.5 px-1 text-[12px] text-foreground-muted"
      >
        <Icon name="lock" className="size-3.5" />
        {strings.card.sent} · {strings.card.reference}{" "}
        <span className="font-semibold tracking-wide text-foreground">{submission.reference}</span>
      </p>
    );
  }

  if (submission.state === "failed") {
    const retryable = submission.reason === "error" || submission.reason === "no-pharmacy";
    return (
      <p
        role="status"
        data-testid="submission-failed"
        className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1 px-1 text-right text-[12px] text-foreground-soft"
      >
        <Icon name="alert" className="size-3.5 shrink-0" />
        <span>{strings.card.notSent[submission.reason]}</span>
        {submission.reason === "sign-in" && (
          <Link href="/sign-in" className="font-semibold underline">
            {strings.card.signInToSend}
          </Link>
        )}
        {retryable && (
          <button type="button" onClick={onRetry} className="font-semibold underline">
            {strings.card.retry}
          </button>
        )}
      </p>
    );
  }

  return (
    <p role="status" data-testid="submission-sending" className="px-1 text-right text-[12px] text-foreground-muted">
      {strings.card.sending}
    </p>
  );
}

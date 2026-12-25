"use client";

import { strings } from "@/lib/i18n/strings";

/**
 * First-use pointer to the + button. It stores only a boolean UI flag — never
 * any patient or card data — so it may safely persist across visits.
 */
export function Coachmark({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div
      role="dialog"
      aria-label={strings.coachmark.title}
      data-testid="coachmark"
      className="navy floating absolute bottom-full left-0 z-30 mb-3 w-[min(18rem,calc(100vw-1rem))] rounded-[var(--radius-card)] px-5 py-4 text-foreground"
    >
      <p className="text-sm font-semibold">{strings.coachmark.title}</p>
      <p className="mt-1 text-sm text-foreground-muted">{strings.coachmark.body}</p>
      <button
        type="button"
        data-testid="coachmark-dismiss"
        onClick={onDismiss}
        className="btn btn-small mt-3"
      >
        {strings.coachmark.dismiss}
      </button>
    </div>
  );
}

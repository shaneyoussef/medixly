"use client";

import { Sheet } from "@/components/ui/Sheet";
import { strings } from "@/lib/i18n/strings";

/**
 * Confirms the draft-discard boundary. The exact boundary (what counts as
 * "leaving" a card) is an open owner decision recorded in DECISIONS.md; an
 * explicit confirm is the safe interim behaviour because nothing is saved.
 */
export function DiscardDialog({
  open,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Sheet open={open} onClose={onCancel} title={strings.card.discardTitle}>
      <p className="pb-4 text-sm text-foreground-muted">{strings.card.discardBody}</p>
      <div className="flex flex-col gap-2 pb-2">
        <button
          type="button"
          data-testid="discard-confirm"
          onClick={onConfirm}
          className="w-full rounded-full bg-danger px-4 py-3.5 font-semibold text-background"
        >
          {strings.card.discardConfirm}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="w-full rounded-full border border-line px-4 py-3.5 font-semibold"
        >
          {strings.card.discardCancel}
        </button>
      </div>
    </Sheet>
  );
}

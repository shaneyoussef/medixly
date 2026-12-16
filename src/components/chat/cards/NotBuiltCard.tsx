"use client";

import { strings } from "@/lib/i18n/strings";
import type { ServiceId } from "@/lib/services/registry";
import { ServiceCardFrame } from "./ServiceCardFrame";

/**
 * Placeholder shown for services whose real form has not been built yet.
 * It is deliberately inert: no fields, no Submit, and an explicit note that
 * nothing reached the pharmacy.
 */
export function NotBuiltCard({
  serviceId,
  openingNote,
  onDiscard,
}: {
  serviceId: ServiceId;
  openingNote: string;
  onDiscard: () => void;
}) {
  return (
    <ServiceCardFrame serviceId={serviceId} phase="input" active devPreview onDiscard={onDiscard}>
      <p className="text-foreground-muted">{strings.card.notBuiltBody}</p>
      {openingNote.length > 0 && (
        <p className="mt-3 rounded-2xl bg-surface-muted px-3 py-2 text-foreground">
          <span className="block text-xs font-medium text-foreground-muted">Your note</span>
          {openingNote}
        </p>
      )}
    </ServiceCardFrame>
  );
}

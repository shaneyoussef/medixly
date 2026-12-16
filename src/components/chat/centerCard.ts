import type { TimelineEntry } from "@/lib/chat/state";

/** Identifies the card the patient is filling, so a new step recenters. */
export function fillTarget(entries: readonly TimelineEntry[]): string {
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index];
    if (entry.kind !== "service_card") continue;
    const step = entry.refill?.step ?? entry.transfer?.step ?? entry.prescription?.step ?? "card";
    const confirmed = Boolean(
      entry.refill?.deliveryConfirmed ||
        entry.transfer?.deliveryConfirmed ||
        entry.prescription?.deliveryConfirmed,
    );
    return `${entry.id}:${step}:${confirmed ? "confirmed" : "open"}`;
  }
  return "";
}

/**
 * The part of the timeline not covered by the floating header and composer,
 * whose heights the chat shell publishes as --header-h and --composer-h.
 */
export function visibleFrame(scroller: HTMLElement): { top: number; bottom: number; height: number } {
  const rect = scroller.getBoundingClientRect();
  const style = getComputedStyle(scroller);
  const covered = (name: string) => parseFloat(style.getPropertyValue(name)) || 0;
  const top = rect.top + covered("--header-h");
  const bottom = rect.bottom - covered("--composer-h");
  return { top, bottom, height: Math.max(0, bottom - top) };
}

/**
 * Brings the new card into view underneath the earlier messages.
 * Those messages stay in the conversation and move up. A card taller than
 * the visible area starts at the top so its fields stay on screen.
 */
export function centerCard(card: HTMLElement, scroller: HTMLElement): void {
  scroller.querySelectorAll<HTMLElement>("[data-centered='true']").forEach((node) => {
    node.style.marginTop = "";
    delete node.dataset.centered;
  });
  card.style.marginTop = "";

  const frame = visibleFrame(scroller);
  const box = card.getBoundingClientRect();
  if (frame.height <= 0 || box.height <= 0) return;

  const gap = 12;
  const delta =
    box.height > frame.height - gap * 2 ? box.top - (frame.top + gap) : box.bottom - (frame.bottom - gap);
  if (delta > 0) scroller.scrollTop = Math.max(0, scroller.scrollTop + delta);
}

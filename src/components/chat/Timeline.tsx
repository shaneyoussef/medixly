"use client";

import { Fragment, useEffect, useLayoutEffect, useRef } from "react";
import { Icon } from "@/components/ui/Icon";
import { strings } from "@/lib/i18n/strings";
import type { RefillKind } from "@/lib/chat/refill";
import type { PrescriptionKind, PrescriptionPhotoMode } from "@/lib/chat/prescription";
import type { TransferPharmacyMode, TransferSource } from "@/lib/chat/transfer";
import type { PatientMessageEntry, TimelineEntry } from "@/lib/chat/state";
import type { AboutPatient } from "@/lib/chat/minorAilment";
import { MinorAilmentCard } from "./cards/MinorAilmentCard";
import { NotBuiltCard } from "./cards/NotBuiltCard";
import { ShopCards } from "./cards/ShopCards";
import { VaccineBookingCard, VaccineUpdates } from "./cards/VaccineCards";
import { VideoCallCard } from "./cards/VideoCallCard";
import { RefillCards } from "./cards/RefillCards";
import { PrescriptionCards } from "./cards/PrescriptionCards";
import { TransferCards } from "./cards/TransferCards";
import { getService } from "@/lib/services/registry";
import { centerCard, fillTarget, visibleFrame } from "./centerCard";
import { CardSubmissionContext, SubmissionStatus } from "./cards/submission";
import { readyToSubmit } from "@/lib/chat/state";
import { dayKey, dayLabel } from "@/lib/chat/dates";

function revealField(target: HTMLElement) {
  if (!target.matches("input, textarea, select")) return;
  const scroller = target.closest(".chat-timeline");
  if (scroller instanceof HTMLElement) {
    const field = target.getBoundingClientRect();
    const frame = visibleFrame(scroller);
    const gap = 12;
    const hidden = field.top < frame.top + gap || field.bottom > frame.bottom - gap;
    if (hidden && frame.height > 0) {
      const centered = field.top - frame.top - Math.max(gap, (frame.height - field.height) / 2);
      scroller.scrollTop += centered;
    }
  }
  target.scrollIntoView({ block: "center", inline: "nearest" });
}

function revealFocusedField(scroller: HTMLElement | null) {
  const active = document.activeElement;
  if (!scroller || !(active instanceof HTMLElement) || !scroller.contains(active)) return;
  revealField(active);
}

function timeLabel(at: number): string {
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(at);
}

function DeliveryHint({ entry, onRetry }: { entry: PatientMessageEntry; onRetry: () => void }) {
  if (entry.delivery === "sent" && !entry.unreadable) {
    return (
      <span
        data-testid="encrypted-badge"
        className="mt-0.5 flex items-center justify-end gap-1 text-[11px] text-foreground-muted"
      >
        <Icon name="lock" className="size-3" />
        {strings.encryption.badge}
      </span>
    );
  }
  if (entry.delivery === "sent") {
    return null;
  }
  if (entry.delivery === "sending") {
    return (
      <span className="mt-0.5 block text-right text-[11px] text-foreground-muted">
        {strings.states.sending}…
      </span>
    );
  }
  return (
    <span className="mt-0.5 flex items-center justify-end gap-2 text-[11px] text-danger">
      {entry.failureHint ?? strings.states.sendFailed}
      <button type="button" onClick={onRetry} className="font-semibold underline">
        {strings.states.retry}
      </button>
    </span>
  );
}

export function Timeline({
  entries,
  onDiscardCard,
  onRetryMessage,
  onRetryRequest,
  onRefillAdd,
  onRefillRemove,
  onRefillSendPrescriptions,
  onRefillEditPrescriptions,
  onRefillChooseFulfillment,
  onRefillAdvance,
  onRefillUpdateDelivery,
  onRefillConfirmDelivery,
  onRefillEditDelivery,
  onTransferChooseSource,
  onTransferAddItem,
  onTransferRemoveItem,
  onTransferSendSource,
  onTransferEditSource,
  onTransferChoosePharmacyMode,
  onTransferUpdatePharmacy,
  onTransferSendPharmacy,
  onTransferEditPharmacy,
  onTransferChooseFulfillment,
  onTransferAdvance,
  onTransferUpdateDelivery,
  onTransferConfirmDelivery,
  onTransferEditDelivery,
  onPrescriptionChooseKind,
  onPrescriptionSendKind,
  onPrescriptionEditKind,
  onPrescriptionChoosePhotoMode,
  onPrescriptionAttachPhoto,
  onPrescriptionSendPhoto,
  onPrescriptionEditPhoto,
  onPrescriptionChooseFulfillment,
  onPrescriptionAdvance,
  onPrescriptionUpdateDelivery,
  onPrescriptionConfirmDelivery,
  onPrescriptionEditDelivery,
  onMinorAilmentChoose,
  onMinorAilmentSubmit,
  onMinorAilmentAnswer,
  onMinorAilmentUndoStop,
  onMinorAilmentBack,
  onMinorAilmentAbout,
  onMinorAilmentScore,
  keyboardHeight,
}: {
  entries: readonly TimelineEntry[];
  onDiscardCard: (id: string) => void;
  onRetryMessage: (id: string) => void;
  onRetryRequest: (id: string) => void;
  onRefillAdd: (cardId: string, kind: RefillKind, value: string) => void;
  onRefillRemove: (cardId: string, prescriptionId: string) => void;
  onRefillSendPrescriptions: (cardId: string) => void;
  onRefillEditPrescriptions: (cardId: string) => void;
  onRefillChooseFulfillment: (cardId: string, fulfillment: "pickup" | "delivery") => void;
  onRefillAdvance: (cardId: string) => void;
  onRefillUpdateDelivery: (cardId: string, delivery: { phone: string; address: string; notes: string }) => void;
  onRefillConfirmDelivery: (cardId: string) => void;
  onRefillEditDelivery: (cardId: string) => void;
  onTransferChooseSource: (cardId: string, source: TransferSource) => void;
  onTransferAddItem: (cardId: string, value: string) => void;
  onTransferRemoveItem: (cardId: string, itemId: string) => void;
  onTransferSendSource: (cardId: string) => void;
  onTransferEditSource: (cardId: string) => void;
  onTransferChoosePharmacyMode: (cardId: string, mode: TransferPharmacyMode) => void;
  onTransferUpdatePharmacy: (
    cardId: string,
    pharmacy: { name: string; phone: string; address: string },
  ) => void;
  onTransferSendPharmacy: (cardId: string) => void;
  onTransferEditPharmacy: (cardId: string) => void;
  onTransferChooseFulfillment: (cardId: string, fulfillment: "pickup" | "delivery") => void;
  onTransferAdvance: (cardId: string) => void;
  onTransferUpdateDelivery: (cardId: string, delivery: { phone: string; address: string; notes: string }) => void;
  onTransferConfirmDelivery: (cardId: string) => void;
  onTransferEditDelivery: (cardId: string) => void;
  onPrescriptionChooseKind: (cardId: string, kind: PrescriptionKind) => void;
  onPrescriptionSendKind: (cardId: string) => void;
  onPrescriptionEditKind: (cardId: string) => void;
  onPrescriptionChoosePhotoMode: (cardId: string, mode: PrescriptionPhotoMode) => void;
  onPrescriptionAttachPhoto: (cardId: string, name: string) => void;
  onPrescriptionSendPhoto: (cardId: string) => void;
  onPrescriptionEditPhoto: (cardId: string) => void;
  onPrescriptionChooseFulfillment: (cardId: string, fulfillment: "pickup" | "delivery") => void;
  onPrescriptionAdvance: (cardId: string) => void;
  onPrescriptionUpdateDelivery: (
    cardId: string,
    delivery: { phone: string; address: string; notes: string },
  ) => void;
  onPrescriptionConfirmDelivery: (cardId: string) => void;
  onPrescriptionEditDelivery: (cardId: string) => void;
  onMinorAilmentChoose: (cardId: string, conditionId: string) => void;
  onMinorAilmentSubmit: (cardId: string) => void;
  onMinorAilmentAnswer: (cardId: string, questionId: string, answer: "yes" | "no") => void;
  onMinorAilmentUndoStop: (cardId: string) => void;
  onMinorAilmentBack: (cardId: string) => void;
  onMinorAilmentAbout: (cardId: string, change: Partial<AboutPatient>) => void;
  onMinorAilmentScore: (cardId: string, questionId: string, value: number) => void;
  keyboardHeight: number | null;
}) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const activeFill = fillTarget(entries);

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && scroller.contains(active) && active.matches("input, textarea, select")) {
      revealField(active);
      return;
    }
    const cards = scroller.querySelectorAll<HTMLElement>("[data-fill-card='true']");
    const card = cards[cards.length - 1];
    if (card) centerCard(card, scroller);
  }, [activeFill, keyboardHeight]);

  // Follow the card the patient is working on, whatever kind it is: when the
  // active card (or its step, or a new outcome card) changes, bring it into
  // view so nobody has to scroll to find the next step.
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    let current: HTMLElement | null = null;
    let currentStep = "";
    let started = false;
    let frame = 0;
    const follow = () => {
      const targets = scroller.querySelectorAll<HTMLElement>("[data-fill-card='true'], [data-reveal='true']");
      const target = targets[targets.length - 1] ?? null;
      const step = target?.dataset.fillStep ?? "";
      if (started && target === current && step === currentStep) return;
      current = target;
      currentStep = step;
      // Whatever is on screen when the chat opens is placed by the layout effect above.
      if (!started) {
        started = true;
        return;
      }
      if (!target) return;
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && scroller.contains(focused) && focused.matches("input, textarea, select")) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => centerCard(target, scroller));
    };
    const observer = new MutationObserver(follow);
    observer.observe(scroller, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-fill-card", "data-fill-step", "data-reveal"],
    });
    follow();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    // The shell height changes on the render after the keyboard resizes.
    // Measuring in that same event still sees the tall layout, so the field
    // stays under the keyboard. Reveal once the new height is on screen.
    revealFocusedField(scrollerRef.current);
  }, [keyboardHeight]);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    let frame = 0;
    const reveal = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => revealFocusedField(scrollerRef.current));
      });
    };
    viewport.addEventListener("resize", reveal);
    viewport.addEventListener("scroll", reveal);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", reveal);
      viewport.removeEventListener("scroll", reveal);
    };
  }, []);

  const renderEntry = (entry: TimelineEntry) => {
          switch (entry.kind) {
            case "patient_message":
              return (
                <div key={entry.id} className="flex flex-col items-end">
                  <div className="user-bubble max-w-[80%] rounded-[20px] px-4 py-2.5">
                    <p
                      data-testid="secure-message"
                      className={`whitespace-pre-wrap break-words text-base leading-6 ${entry.unreadable ? "italic" : ""}`}
                    >
                      {entry.text}
                    </p>
                  </div>
                  <DeliveryHint entry={entry} onRetry={() => onRetryMessage(entry.id)} />
                </div>
              );

            case "pharmacy_message":
              return (
                <div key={entry.id} className="flex flex-col items-start">
                  <div className="max-w-[85%] px-1 py-0.5">
                    <p className="text-xs font-medium text-foreground-muted">{entry.authorName}</p>
                    <p
                      data-testid="secure-message"
                      className={`whitespace-pre-wrap break-words text-base leading-6 ${entry.unreadable ? "italic" : ""}`}
                    >
                      {entry.text}
                    </p>
                  </div>
                  {!entry.unreadable && (
                    <span
                      data-testid="encrypted-badge"
                      className="mt-0.5 flex items-center gap-1 text-[11px] text-foreground-muted"
                    >
                      <Icon name="lock" className="size-3" />
                      {strings.encryption.badge}
                    </span>
                  )}
                  <span className="mt-0.5 text-[11px] text-foreground-muted">{timeLabel(entry.at)}</span>
                </div>
              );

            case "system_note":
              return (
                <p key={entry.id} className="text-center text-xs text-foreground-muted">
                  {entry.text}
                </p>
              );

            case "service_card":
              return (
                <CardSubmissionContext.Provider key={entry.id} value={entry.submission}>
                <div className="flex flex-col gap-1">
                  <p className="text-center text-[11px] text-foreground-muted">
                    {getService(entry.serviceId).label} {strings.card.openedTitle} · {timeLabel(entry.at)}
                  </p>
                  {entry.serviceId === "REFILL" && entry.refill ? (
                    <RefillCards
                      entry={entry}
                      onAdd={(kind, value) => onRefillAdd(entry.id, kind, value)}
                      onRemove={(prescriptionId) => onRefillRemove(entry.id, prescriptionId)}
                      onSendPrescriptions={() => onRefillSendPrescriptions(entry.id)}
                      onEditPrescriptions={() => onRefillEditPrescriptions(entry.id)}
                      onChooseFulfillment={(fulfillment) => onRefillChooseFulfillment(entry.id, fulfillment)}
                      onAdvance={() => onRefillAdvance(entry.id)}
                      onUpdateDelivery={(delivery) => onRefillUpdateDelivery(entry.id, delivery)}
                      onConfirmDelivery={() => onRefillConfirmDelivery(entry.id)}
                      onEditDelivery={() => onRefillEditDelivery(entry.id)}
                      onDiscard={() => onDiscardCard(entry.id)}
                    />
                  ) : entry.serviceId === "TRANSFER" && entry.transfer ? (
                    <TransferCards
                      entry={entry}
                      onChooseSource={(source) => onTransferChooseSource(entry.id, source)}
                      onAddItem={(value) => onTransferAddItem(entry.id, value)}
                      onRemoveItem={(itemId) => onTransferRemoveItem(entry.id, itemId)}
                      onSendSource={() => onTransferSendSource(entry.id)}
                      onEditSource={() => onTransferEditSource(entry.id)}
                      onChoosePharmacyMode={(mode) => onTransferChoosePharmacyMode(entry.id, mode)}
                      onUpdatePharmacy={(pharmacy) => onTransferUpdatePharmacy(entry.id, pharmacy)}
                      onSendPharmacy={() => onTransferSendPharmacy(entry.id)}
                      onEditPharmacy={() => onTransferEditPharmacy(entry.id)}
                      onChooseFulfillment={(fulfillment) => onTransferChooseFulfillment(entry.id, fulfillment)}
                      onAdvance={() => onTransferAdvance(entry.id)}
                      onUpdateDelivery={(delivery) => onTransferUpdateDelivery(entry.id, delivery)}
                      onConfirmDelivery={() => onTransferConfirmDelivery(entry.id)}
                      onEditDelivery={() => onTransferEditDelivery(entry.id)}
                      onDiscard={() => onDiscardCard(entry.id)}
                    />
                  ) : entry.serviceId === "MINOR_AILMENT" && entry.minorAilment ? (
                    <MinorAilmentCard
                      entry={entry}
                      onChoose={(conditionId) => onMinorAilmentChoose(entry.id, conditionId)}
                      onSubmit={() => onMinorAilmentSubmit(entry.id)}
                      onAnswer={(questionId, answer) => onMinorAilmentAnswer(entry.id, questionId, answer)}
                      onUndoStop={() => onMinorAilmentUndoStop(entry.id)}
                      onBack={() => onMinorAilmentBack(entry.id)}
                      onAbout={(change) => onMinorAilmentAbout(entry.id, change)}
                      onScore={(questionId, value) => onMinorAilmentScore(entry.id, questionId, value)}
                      onDiscard={() => onDiscardCard(entry.id)}
                    />
                  ) : entry.serviceId === "SHOP" ? (
                    <ShopCards openingNote={entry.openingNote} onDiscard={() => onDiscardCard(entry.id)} />
                  ) : entry.serviceId === "VACCINE" ? (
                    <VaccineBookingCard onDiscard={() => onDiscardCard(entry.id)} />
                  ) : entry.serviceId === "VIDEO_CALL" ? (
                    <VideoCallCard onDiscard={() => onDiscardCard(entry.id)} />
                  ) : entry.serviceId === "NEW_PRESCRIPTION" && entry.prescription ? (
                    <PrescriptionCards
                      entry={entry}
                      onChooseKind={(kind) => onPrescriptionChooseKind(entry.id, kind)}
                      onSendKind={() => onPrescriptionSendKind(entry.id)}
                      onEditKind={() => onPrescriptionEditKind(entry.id)}
                      onChoosePhotoMode={(mode) => onPrescriptionChoosePhotoMode(entry.id, mode)}
                      onAttachPhoto={(name) => onPrescriptionAttachPhoto(entry.id, name)}
                      onSendPhoto={() => onPrescriptionSendPhoto(entry.id)}
                      onEditPhoto={() => onPrescriptionEditPhoto(entry.id)}
                      onChooseFulfillment={(fulfillment) => onPrescriptionChooseFulfillment(entry.id, fulfillment)}
                      onAdvance={() => onPrescriptionAdvance(entry.id)}
                      onUpdateDelivery={(delivery) => onPrescriptionUpdateDelivery(entry.id, delivery)}
                      onConfirmDelivery={() => onPrescriptionConfirmDelivery(entry.id)}
                      onEditDelivery={() => onPrescriptionEditDelivery(entry.id)}
                      onDiscard={() => onDiscardCard(entry.id)}
                    />
                  ) : (
                    <NotBuiltCard
                      serviceId={entry.serviceId}
                      openingNote={entry.openingNote}
                      onDiscard={() => onDiscardCard(entry.id)}
                    />
                  )}
                  {readyToSubmit(entry) && (
                    <SubmissionStatus submission={entry.submission} onRetry={() => onRetryRequest(entry.id)} />
                  )}
                </div>
                </CardSubmissionContext.Provider>
              );
          }
  };

  return (
    <div
      ref={scrollerRef}
      className="chat-timeline min-h-0 flex-1 overflow-y-auto overscroll-contain px-3"
      style={{
        paddingTop: "calc(var(--header-h, 4.75rem) + 0.5rem)",
        scrollPaddingTop: "var(--header-h, 4.75rem)",
        scrollPaddingBottom: "var(--composer-h, 5rem)",
      }}
      role="log"
      aria-live="polite"
      aria-label={strings.timeline.label}
      onScroll={(event) => {
        // Lets the header show its hairline only once content is underneath.
        const shell = event.currentTarget.closest<HTMLElement>(".chat-shell");
        const scrolled = event.currentTarget.scrollTop > 2 ? "true" : "false";
        if (shell && shell.dataset.scrolled !== scrolled) shell.dataset.scrolled = scrolled;
      }}
      onFocusCapture={(event) => {
        const target = event.target;
        if (!(target instanceof HTMLElement)) return;
        revealField(target);
        window.setTimeout(() => revealField(target), 300);
      }}
    >
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-3">
        {entries.length === 0 && (
          <section data-testid="chat-welcome" className="relative isolate px-3 pt-6 pb-2">
            {/* The website's soft circles, decoration only. */}
            <div aria-hidden="true" className="collage -mx-3 -mb-[28rem]">
              <span className="-right-20 top-[19rem] size-56 bg-[var(--collage-red)]" />
              <span className="right-32 top-[17rem] size-16 bg-[var(--collage-yellow)]" />
              <span className="-left-16 top-[27rem] size-40 bg-[var(--collage-blue)]" />
              <span className="dots left-36 top-[25rem] h-20 w-28" />
            </div>
            <p className="eyebrow">{strings.timeline.emptyEyebrow}</p>
            <h1 className="display mt-3 max-w-[19rem] text-[46px] leading-[46px]">
              {strings.timeline.emptyTitle}
              <br />
              <em>{strings.timeline.emptyTitleEm}</em>
            </h1>
            <p className="mt-4 max-w-[20rem] text-[17px] leading-6 text-foreground-muted">{strings.timeline.emptyBody}</p>
          </section>
        )}
        {entries.map((entry, index) => {
          // A small centred day label wherever the calendar day changes.
          const newDay = index === 0 || dayKey(entry.at) !== dayKey(entries[index - 1].at);
          const node = renderEntry(entry);
          if (!newDay) return node;
          return (
            <Fragment key={`day-${entry.id}`}>
              <p
                data-testid="day-divider"
                className="mx-auto mt-2 w-fit text-[12px] font-semibold text-foreground-muted"
              >
                <time dateTime={new Date(entry.at).toISOString()}>{dayLabel(entry.at)}</time>
              </p>
              {node}
            </Fragment>
          );
        })}

        <VaccineUpdates />

        {/* Room for the floating composer, so the last entry scrolls clear of it. */}
        <div aria-hidden="true" className="shrink-0" style={{ height: "var(--composer-h, 5rem)" }} />
      </div>
    </div>
  );
}

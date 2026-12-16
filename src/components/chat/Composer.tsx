"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { strings } from "@/lib/i18n/strings";
import { getService, type ServiceId } from "@/lib/services/registry";
import type { SyntheticPharmacist } from "@/lib/fixtures/synthetic";
import { Coachmark } from "./Coachmark";

export function ServiceChip({
  serviceId,
  onRemove,
}: {
  serviceId: ServiceId;
  onRemove: () => void;
}) {
  const service = getService(serviceId);
  return (
    <span
      data-testid="service-chip"
      className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-foreground"
    >
      <Icon name={service.icon} className="size-3.5 shrink-0" />
      <span className="truncate">{service.label}</span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`${strings.composer.removeService}: ${service.label}`}
        className="-mr-1 inline-flex size-5 items-center justify-center rounded-full hover:bg-foreground/10"
      >
        <Icon name="close" className="size-3.5" />
      </button>
    </span>
  );
}

export function Composer({
  draftText,
  selectedService,
  canSend,
  offline,
  showCoachmark,
  pharmacist,
  canChoosePharmacist,
  onDraftChange,
  onOpenServiceMenu,
  onRemoveService,
  onSend,
  onDismissCoachmark,
  onChoosePharmacist,
}: {
  draftText: string;
  selectedService: ServiceId | null;
  canSend: boolean;
  offline: boolean;
  showCoachmark: boolean;
  /** Who the message goes to; shown once the composer opens. */
  pharmacist: SyntheticPharmacist | null;
  canChoosePharmacist: boolean;
  onDraftChange: (text: string) => void;
  onOpenServiceMenu: () => void;
  onRemoveService: () => void;
  onSend: () => void;
  onDismissCoachmark: () => void;
  onChoosePharmacist: () => void;
}) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [focused, setFocused] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState(false);

  // Opens into a taller card while the patient is writing, like the ChatGPT
  // composer; stays open while there is a draft or a chosen service.
  const expanded = focused || draftText.length > 0 || selectedService !== null;

  // Grow the input with its content, capped so Send is never pushed off screen.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [draftText, expanded]);

  useEffect(() => {
    if (!voiceNotice) return;
    const timer = window.setTimeout(() => setVoiceNotice(false), 4000);
    return () => window.clearTimeout(timer);
  }, [voiceNotice]);

  // Buttons inside the composer keep the keyboard up, so tapping one does
  // not close the composer and move the button out from under the finger.
  const keepFocus = (event: React.PointerEvent) => {
    if (document.activeElement === textareaRef.current) event.preventDefault();
  };

  return (
    <div className="relative px-6 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div aria-hidden="true" className="composer-scrim pointer-events-none absolute inset-0" />

      {offline && (
        <p
          role="status"
          data-testid="offline-banner"
          className="relative mx-auto mb-2 flex max-w-2xl items-center gap-2 rounded-2xl bg-warning-soft px-4 py-2 text-xs text-warning"
        >
          <Icon name="alert" className="size-4 shrink-0" />
          <span>
            <strong className="font-semibold">{strings.states.offlineTitle}.</strong>{" "}
            {strings.states.offlineBody}
          </span>
        </p>
      )}

      <p role="status" data-testid="voice-notice" className="relative mx-auto max-w-2xl empty:hidden">
        {voiceNotice && (
          <span className="glass mb-2 flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm">
            <Icon name="wave" className="size-4 shrink-0 text-brand-ink" />
            {strings.composer.voiceNotBuilt}
          </span>
        )}
      </p>

      <form
        className="relative mx-auto max-w-xl"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSend) onSend();
        }}
      >
        {showCoachmark && <Coachmark onDismiss={onDismissCoachmark} />}

        <div
          className="composer-pill glass-clear flex min-w-0 flex-col rounded-[32px]"
          data-expanded={expanded}
          data-testid="composer"
        >
          {selectedService && (
            <div className="px-3 pt-2.5">
              <ServiceChip serviceId={selectedService} onRemove={onRemoveService} />
            </div>
          )}

          <div className="composer-grid p-2">
            <button
              type="button"
              data-testid="open-service-menu"
              onPointerDown={keepFocus}
              onClick={() => {
                onDismissCoachmark();
                onOpenServiceMenu();
              }}
              aria-label={strings.composer.openServices}
              className="press inline-flex size-12 shrink-0 items-center justify-center rounded-full text-foreground [grid-area:plus]"
            >
              <Icon name="plus" className="size-[26px]" />
            </button>

            <textarea
              ref={textareaRef}
              rows={1}
              value={draftText}
              data-testid="composer-input"
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              onChange={(event) => onDraftChange(event.target.value)}
              onKeyDown={(event) => {
                // Enter sends on a physical keyboard; Shift+Enter adds a line.
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  if (canSend) onSend();
                }
              }}
              placeholder={
                selectedService ? strings.composer.placeholderWithService : strings.composer.placeholder
              }
              aria-label={
                selectedService ? strings.composer.placeholderWithService : strings.composer.placeholder
              }
              className="composer-input max-h-[120px] min-h-12 min-w-0 resize-none border-0 bg-transparent px-1 py-3 text-[17px] leading-6 outline-none [grid-area:input]"
            />

            {expanded && pharmacist && (
              <PharmacistLabel
                pharmacist={pharmacist}
                canChoose={canChoosePharmacist}
                onChoose={onChoosePharmacist}
                onPointerDown={keepFocus}
              />
            )}

            {expanded ? (
              <button
                type="submit"
                data-testid="composer-send"
                disabled={!canSend}
                onPointerDown={keepFocus}
                aria-label={strings.composer.send}
                className="press glass-rim inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-brand text-brand-contrast transition-colors [grid-area:action] disabled:bg-foreground/10 disabled:text-placeholder"
              >
                <Icon name="arrowUp" className="size-5" />
              </button>
            ) : (
              <button
                type="button"
                data-testid="composer-voice"
                onClick={() => setVoiceNotice(true)}
                aria-label={strings.composer.voice}
                className="press glass-rim inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-brand text-brand-contrast [grid-area:action]"
              >
                <Icon name="wave" className="size-6" />
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}

/** "Sara Demo R.Ph", like the model picker in the ChatGPT composer. */
function PharmacistLabel({
  pharmacist,
  canChoose,
  onChoose,
  onPointerDown,
}: {
  pharmacist: SyntheticPharmacist;
  canChoose: boolean;
  onChoose: () => void;
  onPointerDown: (event: React.PointerEvent) => void;
}) {
  const content = (
    <>
      <span className="truncate font-semibold text-foreground">{pharmacist.displayName}</span>
      <span className="shrink-0 text-foreground-muted">{strings.composer.pharmacistRole}</span>
      {canChoose && <Icon name="chevronDown" className="size-4 shrink-0 text-foreground-muted" />}
    </>
  );
  const className =
    "flex min-w-0 items-center justify-end gap-1.5 self-center px-2 text-[15px] [grid-area:who]";

  if (!canChoose) {
    return (
      <span className={className} data-testid="composer-pharmacist">
        <span className="sr-only">{strings.composer.sendingTo} </span>
        {content}
      </span>
    );
  }
  return (
    <button
      type="button"
      data-testid="composer-pharmacist"
      onPointerDown={onPointerDown}
      onClick={onChoose}
      aria-label={`${strings.composer.sendingTo} ${pharmacist.displayName}. ${strings.pharmacist.choose}`}
      className={`${className} h-10 rounded-full hover:bg-foreground/5`}
    >
      {content}
    </button>
  );
}

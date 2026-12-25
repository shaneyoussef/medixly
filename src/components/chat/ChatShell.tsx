"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type CSSProperties } from "react";
import { strings } from "@/lib/i18n/strings";
import {
  canSend as canSendState,
  chatReducer,
  initialChatState,
  readyToSubmit,
  type ChatState,
  type PatientMessageEntry,
  type PharmacyMessageEntry,
} from "@/lib/chat/state";
import type { RefillDelivery } from "@/lib/chat/refill";
import { saveDeliveryDetails } from "@/lib/profile/saveDeliveryDetails";
import { buildRequestDetails } from "@/lib/requests/details";
import { submitSealedRequest } from "@/lib/requests/submit";
import { findPharmacist, firstAvailablePharmacist, patientCanChoosePharmacist } from "@/lib/fixtures/synthetic";
import { useInstallPrompt } from "@/lib/pwa/useInstallPrompt";
import { useOnline } from "@/lib/pwa/useOnline";
import { useCoachmark } from "@/lib/ui/coachmark";
import { isServiceId, type ServiceId } from "@/lib/services/registry";
import { AppMenu, type MenuViewer } from "./AppMenu";
import { ClearChatDialog } from "./ClearChatDialog";
import { ChatHeader } from "./ChatHeader";
import { Composer } from "./Composer";
import { DiscardDialog } from "./DiscardDialog";
import { InstallSheet } from "./InstallSheet";
import { PharmacistPanel } from "./PharmacistPanel";
import { ServiceMenu } from "./ServiceMenu";
import { useEncryptedThread, type SecureMessage } from "./useEncryptedThread";
import { Timeline } from "./Timeline";
import { useElementHeight } from "./useElementHeight";
import { useKeyboardFrame } from "./useKeyboardFrame";
import { PatientVideoCall } from "@/components/video/PatientVideoCall";
import { patientVideo } from "@/lib/video/usePatientVideo";
import { signInToSend, takePendingSend, takeWebsiteMessage } from "@/lib/chat/pendingSend";
import { ChatViewerContext, needsSignIn } from "./viewerContext";
import { resumeVaccineBooking } from "@/lib/vaccine/resume";

const emptyDelivery: RefillDelivery = { phone: "", address: "", notes: "" };

export function ChatShell({
  viewer = null,
  userId = null,
  savedDelivery = null,
  persistDelivery = false,
}: {
  viewer?: MenuViewer | null;
  userId?: string | null;
  /** Phone, address, and notes already known for a signed-in patient. */
  savedDelivery?: RefillDelivery | null;
  /** Write a confirmed delivery card back to this patient's profile. */
  persistDelivery?: boolean;
} = {}) {
  const [state, dispatch] = useReducer(chatReducer, initialChatState);
  const chatViewer = useMemo(() => ({ userId, isGuest: viewer?.isGuest ?? false }), [userId, viewer?.isGuest]);
  // Sending to the sign-in page happens once, even if several cards are ready.
  const leavingToSignIn = useRef(false);
  const secure = useEncryptedThread({
    role: "patient",
    userId,
    displayName: viewer?.displayName ?? "You",
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const [serviceMenuOpen, setServiceMenuOpen] = useState(false);
  const [pharmacistOpen, setPharmacistOpen] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [pendingDiscardId, setPendingDiscardId] = useState<string | null>(null);

  const online = useOnline();
  const { support: installSupport, promptInstall } = useInstallPrompt();
  const { visible: coachmarkVisible, dismiss: dismissCoachmark } = useCoachmark();

  // Guards a single Send press against double taps producing two entries.
  const sendInFlight = useRef(false);
  const savedDeliveryKey = useRef<string | null>(null);

  useEffect(() => {
    dispatch({ type: "SET_ONLINE", online });
  }, [online]);

  useEffect(() => {
    dispatch({
      type: "HYDRATE_SECURE_MESSAGES",
      messages: secure.messages.map(toTimelineMessage),
    });
  }, [secure.messages]);

  useEffect(() => {
    if (!persistDelivery) return;
    const confirmed = latestConfirmedDelivery(state.entries);
    if (!confirmed) return;
    const key = deliverySaveKey(confirmed.id, confirmed.delivery);
    if (savedDeliveryKey.current === key) return;
    savedDeliveryKey.current = key;
    void saveDeliveryDetails(confirmed.delivery).then((saved) => {
      if (!saved && savedDeliveryKey.current === key) savedDeliveryKey.current = null;
    });
  }, [persistDelivery, state.entries]);

  // A finished card goes to the pharmacy on its own. The card id is the
  // idempotency key, so a retry or a double render can never make two requests.
  const submitting = useRef(new Set<string>());
  useEffect(() => {
    if (!online) return;
    for (const entry of state.entries) {
      if (entry.kind !== "service_card" || entry.submission.state !== "idle") continue;
      if (!readyToSubmit(entry) || submitting.current.has(entry.id)) continue;
      // Not signed in: keep the finished card and sign in first; it sends on the way back.
      if (needsSignIn(chatViewer)) {
        if (!leavingToSignIn.current) {
          leavingToSignIn.current = true;
          signInToSend({ kind: "card", entry });
        }
        return;
      }
      submitting.current.add(entry.id);
      dispatch({ type: "REQUEST_SENDING", id: entry.id });
      void submitSealedRequest({
        userId,
        serviceId: entry.serviceId,
        idempotencyKey: entry.id,
        details: buildRequestDetails(entry),
      }).then((result) => {
        submitting.current.delete(entry.id);
        // A minor ailment is assessed by video: the pharmacist sees the call
        // request next to the sealed answers.
        if (result.ok && entry.minorAilment) {
          void patientVideo.request("now", null);
        }
        dispatch(
          result.ok
            ? { type: "REQUEST_SENT", id: entry.id, requestId: result.requestId, reference: result.reference }
            : { type: "REQUEST_FAILED", id: entry.id, reason: result.reason },
        );
      });
    }
  }, [online, state.entries, userId, chatViewer]);

  // Back from signing in: finish what the patient had started.
  useEffect(() => {
    if (!userId) return;
    const url = new URL(window.location.href);
    if (url.searchParams.has("resume")) {
      url.searchParams.delete("resume");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
    const pending = takePendingSend();
    if (!pending) return;
    if (pending.kind === "card") {
      dispatch({ type: "RESTORE_CARD", entry: pending.entry, noteId: newId(), at: Date.now() });
    } else if (pending.kind === "message") {
      void secure.send(pending.text, newId());
    } else if (pending.kind === "video") {
      void patientVideo.request(pending.preference, pending.time);
    } else {
      void resumeVaccineBooking(pending.plan);
    }
    // Runs once per sign-in; the pending item is removed as it is read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const preferredPharmacist =
    findPharmacist(state.preferredPharmacistId) ?? firstAvailablePharmacist();

  const canSend = canSendState(state);

  const sendText = useCallback(
    (text: string, id: string) => {
      if (needsSignIn(chatViewer)) {
        signInToSend({ kind: "message", text });
        return;
      }
      void secure.send(text, id);
    },
    [secure, chatViewer],
  );

  // A message typed on the website is sent as if it had been typed here.
  useEffect(() => {
    // Waits a tick so React's development double-mount can't spend it twice.
    const timer = window.setTimeout(() => {
      const text = takeWebsiteMessage();
      if (text) sendText(text, newId());
    }, 0);
    return () => window.clearTimeout(timer);
    // Runs once per visit; the message is removed as it is read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSend = useCallback(() => {
    if (sendInFlight.current) return;
    sendInFlight.current = true;
    // Release on the next frame: a genuine second press still works.
    window.setTimeout(() => {
      sendInFlight.current = false;
    }, 0);

    const id = newId();

    if (state.selectedService) {
      dispatch({ type: "SEND", id, at: Date.now() });
      return;
    }

    const text = state.draftText.trim();
    if (!text) return;
    dispatch({ type: "SET_DRAFT_TEXT", text: "" });
    sendText(text, id);
  }, [sendText, state.draftText, state.selectedService]);

  // Choosing a service opens its card straight away. Anything already typed
  // in the composer goes with it as the patient's note.
  const openService = useCallback((serviceId: ServiceId) => {
    dispatch({ type: "SELECT_SERVICE", serviceId });
    dispatch({ type: "SEND", id: newId(), at: Date.now() });
  }, []);

  // "/chat?service=VACCINE" (where /vaccines now points) opens that card once.
  useEffect(() => {
    const url = new URL(window.location.href);
    const requested = url.searchParams.get("service");
    if (!requested) return;
    url.searchParams.delete("service");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    if (isServiceId(requested)) openService(requested);
  }, [openService]);

  const unavailableNotice = useMemo(
    () => preferredPharmacist !== null && preferredPharmacist.availability === "offline",
    [preferredPharmacist],
  );

  const keyboard = useKeyboardFrame();
  // The header and composer float over the conversation; the timeline pads
  // itself by their measured heights so nothing is hidden underneath.
  const headerRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLDivElement | null>(null);
  const headerHeight = useElementHeight(headerRef);
  const composerHeight = useElementHeight(composerRef);
  const overlayVars = {
    ...(headerHeight != null ? { "--header-h": `${headerHeight}px` } : {}),
    ...(composerHeight != null ? { "--composer-h": `${composerHeight}px` } : {}),
  } as CSSProperties;

  return (
    <ChatViewerContext.Provider value={chatViewer}>
    <div
      data-testid="chat-shell"
      data-encryption={secure.status}
      data-home={state.entries.length === 0}
      className="chat-shell fixed inset-x-0 top-0 flex h-[100dvh] flex-col overflow-hidden"
      style={
        keyboard.height == null
          ? overlayVars
          : {
              ...overlayVars,
              height: keyboard.height,
              width: keyboard.width ?? undefined,
              top: keyboard.offsetTop,
              left: keyboard.offsetLeft,
            }
      }
    >
      {state.entries.length === 0 && (
        // The website's own pictures: one made for sky, one for ink.
        <picture className="home-picture">
          <source media="(prefers-color-scheme: dark)" srcSet="/landing/assets/say-hello.webp" width={1176} height={1120} />
          <img src="/app/home.webp" alt="" width={936} height={1560} />
        </picture>
      )}
      <div ref={headerRef} className="pointer-events-none absolute inset-x-0 top-0 z-20">
        <div aria-hidden="true" className="header-strip absolute inset-0" />
        <ChatHeader
          onOpenMenu={() => setMenuOpen(true)}
          onOpenInstall={() => setInstallOpen(true)}
          onOpenPharmacist={() => setPharmacistOpen(true)}
          installSupport={installSupport}
        />
        {unavailableNotice && (
          <p className="pointer-events-auto relative mx-3 mb-2 rounded-2xl bg-surface px-4 py-2 text-xs text-foreground-muted">
            {strings.pharmacist.unavailableNotice}
          </p>
        )}
      </div>

      <Timeline
        keyboardHeight={keyboard.height}
        entries={state.entries}
        onDiscardCard={setPendingDiscardId}
        onRetryMessage={(id) => {
          void secure.retry(id);
        }}
        onRetryRequest={(id) => dispatch({ type: "REQUEST_RETRY", id })}
        onRefillAdd={(cardId, kind, value) =>
          dispatch({
            type: "REFILL_ADD_PRESCRIPTION",
            id: cardId,
            prescription: { id: newId(), kind, value },
          })
        }
        onRefillRemove={(cardId, prescriptionId) =>
          dispatch({ type: "REFILL_REMOVE_PRESCRIPTION", id: cardId, prescriptionId })
        }
        onRefillSendPrescriptions={(cardId) => dispatch({ type: "REFILL_SEND_PRESCRIPTIONS", id: cardId })}
        onRefillEditPrescriptions={(cardId) => dispatch({ type: "REFILL_EDIT_PRESCRIPTIONS", id: cardId })}
        onRefillChooseFulfillment={(cardId, fulfillment) =>
          dispatch({
            type: "REFILL_CHOOSE_FULFILLMENT",
            id: cardId,
            fulfillment,
            saved: savedDelivery ?? emptyDelivery,
          })
        }
        onRefillAdvance={(cardId) =>
          dispatch({ type: "REFILL_ADVANCE_FULFILLMENT", id: cardId, saved: savedDelivery ?? emptyDelivery })
        }
        onRefillUpdateDelivery={(cardId, delivery) =>
          dispatch({ type: "REFILL_UPDATE_DELIVERY", id: cardId, ...delivery })
        }
        onRefillConfirmDelivery={(cardId) => dispatch({ type: "REFILL_CONFIRM_DELIVERY", id: cardId })}
        onRefillEditDelivery={(cardId) => dispatch({ type: "REFILL_EDIT_DELIVERY", id: cardId })}
        onTransferChooseSource={(cardId, source) =>
          dispatch({ type: "TRANSFER_CHOOSE_SOURCE", id: cardId, source })
        }
        onTransferAddItem={(cardId, value) =>
          dispatch({ type: "TRANSFER_ADD_ITEM", id: cardId, itemId: newId(), value })
        }
        onTransferRemoveItem={(cardId, itemId) =>
          dispatch({ type: "TRANSFER_REMOVE_ITEM", id: cardId, itemId })
        }
        onTransferSendSource={(cardId) => dispatch({ type: "TRANSFER_SEND_SOURCE", id: cardId })}
        onTransferEditSource={(cardId) => dispatch({ type: "TRANSFER_EDIT_SOURCE", id: cardId })}
        onTransferChoosePharmacyMode={(cardId, mode) =>
          dispatch({ type: "TRANSFER_CHOOSE_PHARMACY_MODE", id: cardId, mode })
        }
        onTransferUpdatePharmacy={(cardId, pharmacy) =>
          dispatch({ type: "TRANSFER_UPDATE_PHARMACY", id: cardId, ...pharmacy })
        }
        onTransferSendPharmacy={(cardId) => dispatch({ type: "TRANSFER_SEND_PHARMACY", id: cardId })}
        onTransferEditPharmacy={(cardId) => dispatch({ type: "TRANSFER_EDIT_PHARMACY", id: cardId })}
        onTransferChooseFulfillment={(cardId, fulfillment) =>
          dispatch({
            type: "TRANSFER_CHOOSE_FULFILLMENT",
            id: cardId,
            fulfillment,
            saved: savedDelivery ?? emptyDelivery,
          })
        }
        onTransferAdvance={(cardId) =>
          dispatch({ type: "TRANSFER_ADVANCE_FULFILLMENT", id: cardId, saved: savedDelivery ?? emptyDelivery })
        }
        onTransferUpdateDelivery={(cardId, delivery) =>
          dispatch({ type: "TRANSFER_UPDATE_DELIVERY", id: cardId, ...delivery })
        }
        onTransferConfirmDelivery={(cardId) => dispatch({ type: "TRANSFER_CONFIRM_DELIVERY", id: cardId })}
        onTransferEditDelivery={(cardId) => dispatch({ type: "TRANSFER_EDIT_DELIVERY", id: cardId })}
        onPrescriptionChooseKind={(cardId, kind) =>
          dispatch({ type: "PRESCRIPTION_CHOOSE_KIND", id: cardId, kind })
        }
        onPrescriptionSendKind={(cardId) => dispatch({ type: "PRESCRIPTION_SEND_KIND", id: cardId })}
        onPrescriptionEditKind={(cardId) => dispatch({ type: "PRESCRIPTION_EDIT_KIND", id: cardId })}
        onPrescriptionChoosePhotoMode={(cardId, mode) =>
          dispatch({ type: "PRESCRIPTION_CHOOSE_PHOTO_MODE", id: cardId, mode })
        }
        onPrescriptionAttachPhoto={(cardId, name) =>
          dispatch({ type: "PRESCRIPTION_ATTACH_PHOTO", id: cardId, name })
        }
        onPrescriptionSendPhoto={(cardId) => dispatch({ type: "PRESCRIPTION_SEND_PHOTO", id: cardId })}
        onPrescriptionEditPhoto={(cardId) => dispatch({ type: "PRESCRIPTION_EDIT_PHOTO", id: cardId })}
        onPrescriptionChooseFulfillment={(cardId, fulfillment) =>
          dispatch({
            type: "PRESCRIPTION_CHOOSE_FULFILLMENT",
            id: cardId,
            fulfillment,
            saved: savedDelivery ?? emptyDelivery,
          })
        }
        onPrescriptionAdvance={(cardId) =>
          dispatch({
            type: "PRESCRIPTION_ADVANCE_FULFILLMENT",
            id: cardId,
            saved: savedDelivery ?? emptyDelivery,
          })
        }
        onPrescriptionUpdateDelivery={(cardId, delivery) =>
          dispatch({ type: "PRESCRIPTION_UPDATE_DELIVERY", id: cardId, ...delivery })
        }
        onPrescriptionConfirmDelivery={(cardId) =>
          dispatch({ type: "PRESCRIPTION_CONFIRM_DELIVERY", id: cardId })
        }
        onPrescriptionEditDelivery={(cardId) => dispatch({ type: "PRESCRIPTION_EDIT_DELIVERY", id: cardId })}
        onMinorAilmentChoose={(cardId, conditionId) =>
          dispatch({ type: "MINOR_AILMENT_CHOOSE", id: cardId, conditionId })
        }
        onMinorAilmentSubmit={(cardId) => dispatch({ type: "MINOR_AILMENT_SUBMIT", id: cardId })}
        onMinorAilmentAnswer={(cardId, questionId, answer) =>
          dispatch({ type: "MINOR_AILMENT_ANSWER", id: cardId, questionId, answer })
        }
        onMinorAilmentUndoStop={(cardId) => dispatch({ type: "MINOR_AILMENT_UNDO_STOP", id: cardId })}
        onMinorAilmentBack={(cardId) => dispatch({ type: "MINOR_AILMENT_BACK", id: cardId })}
        onMinorAilmentAbout={(cardId, change) => dispatch({ type: "MINOR_AILMENT_ABOUT", id: cardId, change })}
        onMinorAilmentScore={(cardId, questionId, value) =>
          dispatch({ type: "MINOR_AILMENT_SCORE", id: cardId, questionId, value })
        }
      />

      <div ref={composerRef} className="absolute inset-x-0 bottom-0 z-20">
      <Composer
        draftText={state.draftText}
        selectedService={state.selectedService}
        canSend={canSend}
        offline={!online}
        // Home screen only: once a form is open the tip would cover its fields.
        showCoachmark={coachmarkVisible && state.entries.length === 0}
        pharmacist={preferredPharmacist}
        canChoosePharmacist={patientCanChoosePharmacist()}
        onChoosePharmacist={() => setPharmacistOpen(true)}
        onDraftChange={(text) => dispatch({ type: "SET_DRAFT_TEXT", text })}
        onOpenServiceMenu={() => setServiceMenuOpen(true)}
        onRemoveService={() => dispatch({ type: "CLEAR_SERVICE" })}
        onSend={handleSend}
        onDismissCoachmark={dismissCoachmark}
      />
      </div>

      <AppMenu
        viewer={viewer}
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        onOpenPharmacist={() => setPharmacistOpen(true)}
        onOpenInstall={() => setInstallOpen(true)}
        onClearChat={() => setClearOpen(true)}
      />
      <PatientVideoCall />
      <ClearChatDialog open={clearOpen} onClose={() => setClearOpen(false)} />
      <ServiceMenu
        open={serviceMenuOpen}
        onClose={() => setServiceMenuOpen(false)}
        onSelect={openService}
      />
      <PharmacistPanel
        open={pharmacistOpen}
        onClose={() => setPharmacistOpen(false)}
        preferredId={state.preferredPharmacistId}
        onChoose={(pharmacistId) => dispatch({ type: "SET_PREFERRED_PHARMACIST", pharmacistId })}
      />
      <InstallSheet
        open={installOpen}
        onClose={() => setInstallOpen(false)}
        support={installSupport}
        onInstall={() => void promptInstall()}
      />
      <DiscardDialog
        open={pendingDiscardId !== null}
        onCancel={() => setPendingDiscardId(null)}
        onConfirm={() => {
          if (pendingDiscardId) dispatch({ type: "DISCARD_CARD", id: pendingDiscardId });
          setPendingDiscardId(null);
        }}
      />
    </div>
    </ChatViewerContext.Provider>
  );
}

function latestConfirmedDelivery(
  entries: ChatState["entries"],
): { id: string; delivery: RefillDelivery } | null {
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index];
    if (entry.kind !== "service_card") continue;
    if (entry.refill?.deliveryConfirmed) return { id: entry.id, delivery: entry.refill.delivery };
    if (entry.transfer?.deliveryConfirmed) return { id: entry.id, delivery: entry.transfer.delivery };
    if (entry.prescription?.deliveryConfirmed) return { id: entry.id, delivery: entry.prescription.delivery };
  }
  return null;
}

function deliverySaveKey(id: string, delivery: RefillDelivery): string {
  return `${id}\n${delivery.phone}\n${delivery.address}\n${delivery.notes}`;
}

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `local_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function toTimelineMessage(message: SecureMessage): PatientMessageEntry | PharmacyMessageEntry {
  if (message.direction === "outgoing") {
    return {
      kind: "patient_message",
      id: message.id,
      at: message.at,
      text: message.text,
      delivery: message.delivery,
      unreadable: message.unreadable,
      failureHint: message.failureHint,
    };
  }
  return {
    kind: "pharmacy_message",
    id: message.id,
    at: message.at,
    text: message.text,
    authorName: message.authorName,
    unreadable: message.unreadable,
  };
}

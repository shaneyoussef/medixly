import type { ServiceId } from "@/lib/services/registry";
import {
  answerMinorAilment,
  backMinorAilment,
  chooseMinorAilment,
  initialMinorAilmentState,
  submitMinorAilment,
  undoMinorAilmentStop,
  scoreMinorAilment,
  updateAboutPatient,
  type AboutPatient,
  type MinorAilmentState,
} from "./minorAilment";
import {
  addPrescription,
  advanceFulfillment,
  chooseFulfillment,
  confirmDelivery,
  editDelivery,
  editPrescriptions,
  initialRefillState,
  removePrescription,
  sendPrescriptions,
  updateDelivery,
  type RefillDelivery,
  type RefillFulfillment,
  type RefillPrescription,
  type RefillState,
} from "./refill";
import {
  addTransferItem,
  advanceTransferFulfillment,
  choosePharmacyMode,
  chooseSource,
  chooseTransferFulfillment,
  confirmTransferDelivery,
  editPharmacy,
  editSource,
  editTransferDelivery,
  initialTransferState,
  removeTransferItem,
  sendPharmacy,
  sendSource,
  updatePharmacy,
  updateTransferDelivery,
  type TransferPharmacyMode,
  type TransferSource,
  type TransferState,
} from "./transfer";
import {
  advancePrescriptionFulfillment,
  attachPhoto,
  choosePhotoMode,
  choosePrescriptionFulfillment,
  choosePrescriptionKind,
  confirmPrescriptionDelivery,
  editPhoto,
  editPrescriptionDelivery,
  editPrescriptionKind,
  initialPrescriptionState,
  sendPhoto,
  sendPrescriptionKind,
  updatePrescriptionDelivery,
  type PrescriptionKind,
  type PrescriptionPhotoMode,
  type PrescriptionState,
} from "./prescription";

/**
 * Chat shell state.
 *
 * Everything here lives in memory for the life of the tab. Unfinished service
 * card answers are never written to localStorage, IndexedDB or the server —
 * only an explicit Submit creates a durable record (build section C onward).
 */

export type DeliveryState = "sending" | "sent" | "failed";

export interface PatientMessageEntry {
  readonly kind: "patient_message";
  readonly id: string;
  readonly at: number;
  readonly text: string;
  readonly delivery: DeliveryState;
  /** Set when this device cannot open a sealed envelope. */
  readonly unreadable?: boolean;
  readonly failureHint?: string;
}

export interface PharmacyMessageEntry {
  readonly kind: "pharmacy_message";
  readonly id: string;
  readonly at: number;
  readonly text: string;
  readonly authorName: string;
  readonly unreadable?: boolean;
}

export interface SystemNoteEntry {
  readonly kind: "system_note";
  readonly id: string;
  readonly at: number;
  readonly text: string;
}

/** Why a finished card has not reached the pharmacy. */
export type SubmissionFailure = "sign-in" | "no-pharmacy" | "not-connected" | "other-device" | "error";

/**
 * Where a finished card is on its way to the pharmacy. Only `sent` means a
 * real request exists; the card says "Submitted" only then.
 */
export type RequestSubmission =
  | { readonly state: "idle" }
  | { readonly state: "sending" }
  | { readonly state: "sent"; readonly requestId: string; readonly reference: string }
  | { readonly state: "failed"; readonly reason: SubmissionFailure };

/**
 * A service card in the timeline. `open` means the patient is filling it in
 * and the pharmacy cannot see any of it. Only `submitted` corresponds to a
 * real ServiceRequest.
 */
export interface ServiceCardEntry {
  readonly kind: "service_card";
  readonly id: string;
  readonly at: number;
  readonly serviceId: ServiceId;
  readonly status: "open" | "submitted";
  /** Optional text the patient typed in the composer when opening the card. */
  readonly openingNote: string;
  /** Set only once a server submission has created a request. */
  readonly requestId: string | null;
  /** The real submission, once the patient has finished the card. */
  readonly submission: RequestSubmission;
  /** Present only for a refill. The steps never leave this tab until a real request exists. */
  readonly refill: RefillState | null;
  /** Present only for a transfer. The steps never leave this tab until a real request exists. */
  readonly transfer: TransferState | null;
  /** Present only for an uploaded prescription. The photo never leaves this tab until a real request exists. */
  readonly prescription: PrescriptionState | null;
  /** Present only for a minor ailment. The choice never leaves this tab until a real request exists. */
  readonly minorAilment: MinorAilmentState | null;
}

export type TimelineEntry =
  | PatientMessageEntry
  | PharmacyMessageEntry
  | SystemNoteEntry
  | ServiceCardEntry;

export interface ChatState {
  readonly entries: readonly TimelineEntry[];
  readonly selectedService: ServiceId | null;
  readonly draftText: string;
  readonly online: boolean;
  readonly preferredPharmacistId: string | null;
}

export const initialChatState: ChatState = {
  entries: [],
  selectedService: null,
  draftText: "",
  online: true,
  preferredPharmacistId: null,
};

export type ChatAction =
  | { type: "SELECT_SERVICE"; serviceId: ServiceId }
  | { type: "CLEAR_SERVICE" }
  | { type: "SET_DRAFT_TEXT"; text: string }
  /** One Send press. `id` makes repeated presses of the same press idempotent. */
  | { type: "SEND"; id: string; at: number }
  | { type: "MESSAGE_DELIVERED"; id: string }
  | { type: "MESSAGE_FAILED"; id: string }
  | { type: "RETRY_MESSAGE"; id: string }
  | { type: "DISCARD_CARD"; id: string }
  | { type: "SET_ONLINE"; online: boolean }
  | { type: "SET_PREFERRED_PHARMACIST"; pharmacistId: string | null }
  | { type: "RECEIVE_PHARMACY_MESSAGE"; id: string; at: number; text: string; authorName: string }
  | {
      type: "HYDRATE_SECURE_MESSAGES";
      messages: readonly (PatientMessageEntry | PharmacyMessageEntry)[];
    }
  | { type: "REQUEST_SENDING"; id: string }
  | { type: "REQUEST_SENT"; id: string; requestId: string; reference: string }
  | { type: "REQUEST_FAILED"; id: string; reason: SubmissionFailure }
  | { type: "REQUEST_RETRY"; id: string }
  /** A card the patient finished before signing in, brought back after sign-in to send. */
  | { type: "RESTORE_CARD"; entry: ServiceCardEntry; noteId: string; at: number }
  | { type: "REFILL_ADD_PRESCRIPTION"; id: string; prescription: RefillPrescription }
  | { type: "REFILL_REMOVE_PRESCRIPTION"; id: string; prescriptionId: string }
  | { type: "REFILL_SEND_PRESCRIPTIONS"; id: string }
  | { type: "REFILL_EDIT_PRESCRIPTIONS"; id: string }
  | {
      type: "REFILL_CHOOSE_FULFILLMENT";
      id: string;
      fulfillment: RefillFulfillment;
      saved: RefillDelivery;
    }
  | { type: "REFILL_ADVANCE_FULFILLMENT"; id: string; saved: RefillDelivery }
  | {
      type: "REFILL_UPDATE_DELIVERY";
      id: string;
      phone: string;
      address: string;
      notes: string;
    }
  | { type: "REFILL_CONFIRM_DELIVERY"; id: string }
  | { type: "REFILL_EDIT_DELIVERY"; id: string }
  | { type: "TRANSFER_CHOOSE_SOURCE"; id: string; source: TransferSource }
  | { type: "TRANSFER_ADD_ITEM"; id: string; itemId: string; value: string }
  | { type: "TRANSFER_REMOVE_ITEM"; id: string; itemId: string }
  | { type: "TRANSFER_SEND_SOURCE"; id: string }
  | { type: "TRANSFER_EDIT_SOURCE"; id: string }
  | { type: "TRANSFER_CHOOSE_PHARMACY_MODE"; id: string; mode: TransferPharmacyMode }
  | {
      type: "TRANSFER_UPDATE_PHARMACY";
      id: string;
      name: string;
      phone: string;
      address: string;
    }
  | { type: "TRANSFER_SEND_PHARMACY"; id: string }
  | { type: "TRANSFER_EDIT_PHARMACY"; id: string }
  | {
      type: "TRANSFER_CHOOSE_FULFILLMENT";
      id: string;
      fulfillment: RefillFulfillment;
      saved: RefillDelivery;
    }
  | { type: "TRANSFER_ADVANCE_FULFILLMENT"; id: string; saved: RefillDelivery }
  | {
      type: "TRANSFER_UPDATE_DELIVERY";
      id: string;
      phone: string;
      address: string;
      notes: string;
    }
  | { type: "TRANSFER_CONFIRM_DELIVERY"; id: string }
  | { type: "TRANSFER_EDIT_DELIVERY"; id: string }
  | { type: "PRESCRIPTION_CHOOSE_KIND"; id: string; kind: PrescriptionKind }
  | { type: "PRESCRIPTION_SEND_KIND"; id: string }
  | { type: "PRESCRIPTION_EDIT_KIND"; id: string }
  | { type: "PRESCRIPTION_CHOOSE_PHOTO_MODE"; id: string; mode: PrescriptionPhotoMode }
  | { type: "PRESCRIPTION_ATTACH_PHOTO"; id: string; name: string }
  | { type: "PRESCRIPTION_SEND_PHOTO"; id: string }
  | { type: "PRESCRIPTION_EDIT_PHOTO"; id: string }
  | {
      type: "PRESCRIPTION_CHOOSE_FULFILLMENT";
      id: string;
      fulfillment: RefillFulfillment;
      saved: RefillDelivery;
    }
  | { type: "PRESCRIPTION_ADVANCE_FULFILLMENT"; id: string; saved: RefillDelivery }
  | {
      type: "PRESCRIPTION_UPDATE_DELIVERY";
      id: string;
      phone: string;
      address: string;
      notes: string;
    }
  | { type: "PRESCRIPTION_CONFIRM_DELIVERY"; id: string }
  | { type: "PRESCRIPTION_EDIT_DELIVERY"; id: string }
  | { type: "MINOR_AILMENT_CHOOSE"; id: string; conditionId: string }
  | { type: "MINOR_AILMENT_SUBMIT"; id: string }
  | { type: "MINOR_AILMENT_ANSWER"; id: string; questionId: string; answer: "yes" | "no" }
  | { type: "MINOR_AILMENT_UNDO_STOP"; id: string }
  | { type: "MINOR_AILMENT_BACK"; id: string }
  | { type: "MINOR_AILMENT_ABOUT"; id: string; change: Partial<AboutPatient> }
  | { type: "MINOR_AILMENT_SCORE"; id: string; questionId: string; value: number };

function mapMinorAilment(
  state: ChatState,
  id: string,
  update: (ailment: MinorAilmentState) => MinorAilmentState | null,
): ChatState {
  let changed = false;
  const entries = state.entries.flatMap((entry) => {
    if (entry.kind !== "service_card" || entry.id !== id || entry.status !== "open" || !entry.minorAilment) {
      return [entry];
    }
    const minorAilment = update(entry.minorAilment);
    if (!minorAilment) return [entry];
    changed = true;
    return [{ ...entry, minorAilment }];
  });
  return changed ? { ...state, entries } : state;
}

function mapRefill(
  state: ChatState,
  id: string,
  update: (refill: RefillState) => RefillState | null,
): ChatState {
  let changed = false;
  const entries = state.entries.flatMap((entry) => {
    if (entry.kind !== "service_card" || entry.id !== id || entry.status !== "open" || !entry.refill) {
      return [entry];
    }
    const refill = update(entry.refill);
    if (!refill) return [entry];
    changed = true;
    return [{ ...entry, refill }];
  });
  return changed ? { ...state, entries } : state;
}

function mapTransfer(
  state: ChatState,
  id: string,
  update: (transfer: TransferState) => TransferState | null,
): ChatState {
  let changed = false;
  const entries = state.entries.flatMap((entry) => {
    if (entry.kind !== "service_card" || entry.id !== id || entry.status !== "open" || !entry.transfer) {
      return [entry];
    }
    const transfer = update(entry.transfer);
    if (!transfer) return [entry];
    changed = true;
    return [{ ...entry, transfer }];
  });
  return changed ? { ...state, entries } : state;
}

function mapPrescription(
  state: ChatState,
  id: string,
  update: (prescription: PrescriptionState) => PrescriptionState | null,
): ChatState {
  let changed = false;
  const entries = state.entries.flatMap((entry) => {
    if (entry.kind !== "service_card" || entry.id !== id || entry.status !== "open" || !entry.prescription) {
      return [entry];
    }
    const prescription = update(entry.prescription);
    if (!prescription) return [entry];
    changed = true;
    return [{ ...entry, prescription }];
  });
  return changed ? { ...state, entries } : state;
}

function hasEntry(state: ChatState, id: string): boolean {
  return state.entries.some((entry) => entry.id === id);
}

function replaceEntry(
  state: ChatState,
  id: string,
  update: (entry: TimelineEntry) => TimelineEntry,
): ChatState {
  let changed = false;
  const entries = state.entries.map((entry) => {
    if (entry.id !== id) return entry;
    changed = true;
    return update(entry);
  });
  return changed ? { ...state, entries } : state;
}

/**
 * The chat reducer. Card steps are handled by `cardReducer`; this layer adds
 * the real submission and freezes a card once it is on its way, so what the
 * pharmacy received can never drift from what the patient sees.
 */
export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case "REQUEST_SENDING":
      return updateSubmission(state, action.id, (current) =>
        current.state === "idle" || current.state === "failed" ? { state: "sending" } : current,
      );
    case "REQUEST_SENT":
      return {
        ...state,
        entries: state.entries.map((entry) =>
          entry.kind === "service_card" && entry.id === action.id
            ? {
                ...entry,
                status: "submitted" as const,
                requestId: action.requestId,
                submission: { state: "sent" as const, requestId: action.requestId, reference: action.reference },
              }
            : entry,
        ),
      };
    case "REQUEST_FAILED":
      return updateSubmission(state, action.id, (current) =>
        current.state === "sent" ? current : { state: "failed", reason: action.reason },
      );
    case "REQUEST_RETRY":
      return updateSubmission(state, action.id, (current) => (current.state === "failed" ? { state: "idle" } : current));
    case "RESTORE_CARD": {
      if (state.entries.some((entry) => entry.id === action.entry.id)) return state;
      const note: SystemNoteEntry = { kind: "system_note", id: action.noteId, at: action.at, text: "Signed in. Sending your request." };
      const card: ServiceCardEntry = {
        ...action.entry,
        at: action.at,
        status: "open",
        requestId: null,
        submission: { state: "idle" },
      };
      return { ...state, entries: [...state.entries, note, card] };
    }
    default:
      break;
  }

  if (isCardAction(action) && cardIsLocked(state, action.id)) return state;
  return cardReducer(state, action);
}

function updateSubmission(
  state: ChatState,
  id: string,
  next: (current: RequestSubmission) => RequestSubmission,
): ChatState {
  let changed = false;
  const entries = state.entries.map((entry) => {
    if (entry.kind !== "service_card" || entry.id !== id) return entry;
    const submission = next(entry.submission);
    if (submission === entry.submission) return entry;
    changed = true;
    return { ...entry, submission };
  });
  return changed ? { ...state, entries } : state;
}

function isCardAction(action: ChatAction): action is ChatAction & { id: string } {
  return (
    action.type === "DISCARD_CARD" ||
    action.type.startsWith("REFILL_") ||
    action.type.startsWith("TRANSFER_") ||
    action.type.startsWith("PRESCRIPTION_") ||
    action.type.startsWith("MINOR_AILMENT_")
  );
}

function cardIsLocked(state: ChatState, id: string): boolean {
  const entry = state.entries.find((item) => item.kind === "service_card" && item.id === id);
  return (
    entry?.kind === "service_card" &&
    (entry.submission.state === "sending" || entry.submission.state === "sent")
  );
}

/**
 * The patient has finished every step of this card, so it is ready to go to
 * the pharmacy. Services without a finished card never are.
 */
export function readyToSubmit(entry: ServiceCardEntry): boolean {
  if (entry.refill) return entry.refill.step === "confirmed";
  if (entry.transfer) return entry.transfer.step === "confirmed";
  if (entry.prescription) return entry.prescription.step === "confirmed";
  if (entry.minorAilment) {
    return entry.minorAilment.submitted && entry.minorAilment.step === "sent" && entry.minorAilment.conditionId !== null;
  }
  return false;
}

function cardReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case "SELECT_SERVICE":
      return { ...state, selectedService: action.serviceId };

    case "CLEAR_SERVICE":
      return { ...state, selectedService: null };

    case "SET_DRAFT_TEXT":
      return { ...state, draftText: action.text };

    case "SEND": {
      // Idempotent: a double tap or a retried event reuses the same id.
      if (hasEntry(state, action.id)) return state;

      const text = state.draftText.trim();

      if (state.selectedService) {
        // Send opens the service form. It never submits clinical answers.
        const card: ServiceCardEntry = {
          kind: "service_card",
          id: action.id,
          at: action.at,
          serviceId: state.selectedService,
          status: "open",
          openingNote: text,
          requestId: null,
          submission: { state: "idle" },
          refill: state.selectedService === "REFILL" ? initialRefillState() : null,
          transfer: state.selectedService === "TRANSFER" ? initialTransferState() : null,
          prescription: state.selectedService === "NEW_PRESCRIPTION" ? initialPrescriptionState() : null,
          minorAilment: state.selectedService === "MINOR_AILMENT" ? initialMinorAilmentState() : null,
        };
        return {
          ...state,
          entries: [...state.entries, card],
          selectedService: null,
          draftText: "",
        };
      }

      if (text.length === 0) return state;

      const message: PatientMessageEntry = {
        kind: "patient_message",
        id: action.id,
        at: action.at,
        text,
        delivery: state.online ? "sending" : "failed",
      };
      return { ...state, entries: [...state.entries, message], draftText: "" };
    }

    case "MESSAGE_DELIVERED":
      return replaceEntry(state, action.id, (entry) =>
        entry.kind === "patient_message" ? { ...entry, delivery: "sent" } : entry,
      );

    case "MESSAGE_FAILED":
      return replaceEntry(state, action.id, (entry) =>
        entry.kind === "patient_message" ? { ...entry, delivery: "failed" } : entry,
      );

    case "RETRY_MESSAGE":
      return replaceEntry(state, action.id, (entry) =>
        entry.kind === "patient_message" ? { ...entry, delivery: "sending" } : entry,
      );

    case "DISCARD_CARD": {
      // A discarded card leaves no trace: its answers were only ever in memory.
      const open = state.entries.some(
        (entry) => entry.id === action.id && entry.kind === "service_card" && entry.status === "open",
      );
      if (!open) return state;
      return { ...state, entries: state.entries.filter((entry) => entry.id !== action.id) };
    }

    case "REFILL_ADD_PRESCRIPTION":
      return mapRefill(state, action.id, (refill) => addPrescription(refill, action.prescription));

    case "REFILL_REMOVE_PRESCRIPTION":
      return mapRefill(state, action.id, (refill) => removePrescription(refill, action.prescriptionId));

    case "REFILL_SEND_PRESCRIPTIONS":
      return mapRefill(state, action.id, sendPrescriptions);

    case "REFILL_EDIT_PRESCRIPTIONS":
      return mapRefill(state, action.id, editPrescriptions);

    case "REFILL_CHOOSE_FULFILLMENT":
      return mapRefill(state, action.id, (refill) =>
        chooseFulfillment(refill, action.fulfillment, action.saved),
      );

    case "REFILL_ADVANCE_FULFILLMENT":
      return mapRefill(state, action.id, (refill) => advanceFulfillment(refill, action.saved));

    case "REFILL_UPDATE_DELIVERY":
      return mapRefill(state, action.id, (refill) =>
        updateDelivery(refill, { phone: action.phone, address: action.address, notes: action.notes }),
      );

    case "REFILL_CONFIRM_DELIVERY":
      return mapRefill(state, action.id, confirmDelivery);

    case "REFILL_EDIT_DELIVERY":
      return mapRefill(state, action.id, editDelivery);

    case "TRANSFER_CHOOSE_SOURCE":
      return mapTransfer(state, action.id, (transfer) => chooseSource(transfer, action.source));

    case "TRANSFER_ADD_ITEM":
      return mapTransfer(state, action.id, (transfer) =>
        addTransferItem(transfer, { id: action.itemId, value: action.value }),
      );

    case "TRANSFER_REMOVE_ITEM":
      return mapTransfer(state, action.id, (transfer) => removeTransferItem(transfer, action.itemId));

    case "TRANSFER_SEND_SOURCE":
      return mapTransfer(state, action.id, sendSource);

    case "TRANSFER_EDIT_SOURCE":
      return mapTransfer(state, action.id, editSource);

    case "TRANSFER_CHOOSE_PHARMACY_MODE":
      return mapTransfer(state, action.id, (transfer) => choosePharmacyMode(transfer, action.mode));

    case "TRANSFER_UPDATE_PHARMACY":
      return mapTransfer(state, action.id, (transfer) =>
        updatePharmacy(transfer, { name: action.name, phone: action.phone, address: action.address }),
      );

    case "TRANSFER_SEND_PHARMACY":
      return mapTransfer(state, action.id, sendPharmacy);

    case "TRANSFER_EDIT_PHARMACY":
      return mapTransfer(state, action.id, editPharmacy);

    case "TRANSFER_CHOOSE_FULFILLMENT":
      return mapTransfer(state, action.id, (transfer) =>
        chooseTransferFulfillment(transfer, action.fulfillment, action.saved),
      );

    case "TRANSFER_ADVANCE_FULFILLMENT":
      return mapTransfer(state, action.id, (transfer) => advanceTransferFulfillment(transfer, action.saved));

    case "TRANSFER_UPDATE_DELIVERY":
      return mapTransfer(state, action.id, (transfer) =>
        updateTransferDelivery(transfer, {
          phone: action.phone,
          address: action.address,
          notes: action.notes,
        }),
      );

    case "TRANSFER_CONFIRM_DELIVERY":
      return mapTransfer(state, action.id, confirmTransferDelivery);

    case "TRANSFER_EDIT_DELIVERY":
      return mapTransfer(state, action.id, editTransferDelivery);

    case "PRESCRIPTION_CHOOSE_KIND":
      return mapPrescription(state, action.id, (prescription) => choosePrescriptionKind(prescription, action.kind));

    case "PRESCRIPTION_SEND_KIND":
      return mapPrescription(state, action.id, sendPrescriptionKind);

    case "PRESCRIPTION_EDIT_KIND":
      return mapPrescription(state, action.id, editPrescriptionKind);

    case "PRESCRIPTION_CHOOSE_PHOTO_MODE":
      return mapPrescription(state, action.id, (prescription) => choosePhotoMode(prescription, action.mode));

    case "PRESCRIPTION_ATTACH_PHOTO":
      return mapPrescription(state, action.id, (prescription) => attachPhoto(prescription, action.name));

    case "PRESCRIPTION_SEND_PHOTO":
      return mapPrescription(state, action.id, sendPhoto);

    case "PRESCRIPTION_EDIT_PHOTO":
      return mapPrescription(state, action.id, editPhoto);

    case "PRESCRIPTION_CHOOSE_FULFILLMENT":
      return mapPrescription(state, action.id, (prescription) =>
        choosePrescriptionFulfillment(prescription, action.fulfillment, action.saved),
      );

    case "PRESCRIPTION_ADVANCE_FULFILLMENT":
      return mapPrescription(state, action.id, (prescription) =>
        advancePrescriptionFulfillment(prescription, action.saved),
      );

    case "PRESCRIPTION_UPDATE_DELIVERY":
      return mapPrescription(state, action.id, (prescription) =>
        updatePrescriptionDelivery(prescription, {
          phone: action.phone,
          address: action.address,
          notes: action.notes,
        }),
      );

    case "PRESCRIPTION_CONFIRM_DELIVERY":
      return mapPrescription(state, action.id, confirmPrescriptionDelivery);

    case "PRESCRIPTION_EDIT_DELIVERY":
      return mapPrescription(state, action.id, editPrescriptionDelivery);

    case "MINOR_AILMENT_CHOOSE":
      return mapMinorAilment(state, action.id, (ailment) => chooseMinorAilment(ailment, action.conditionId));

    case "MINOR_AILMENT_SUBMIT":
      return mapMinorAilment(state, action.id, (ailment) => submitMinorAilment(ailment));

    case "MINOR_AILMENT_ANSWER":
      return mapMinorAilment(state, action.id, (ailment) => answerMinorAilment(ailment, action.questionId, action.answer));

    case "MINOR_AILMENT_UNDO_STOP":
      return mapMinorAilment(state, action.id, undoMinorAilmentStop);

    case "MINOR_AILMENT_BACK":
      return mapMinorAilment(state, action.id, backMinorAilment);

    case "MINOR_AILMENT_SCORE":
      return mapMinorAilment(state, action.id, (ailment) => scoreMinorAilment(ailment, action.questionId, action.value));

    case "MINOR_AILMENT_ABOUT":
      return mapMinorAilment(state, action.id, (ailment) => updateAboutPatient(ailment, action.change));

    case "SET_ONLINE":
      return state.online === action.online ? state : { ...state, online: action.online };

    case "SET_PREFERRED_PHARMACIST":
      return { ...state, preferredPharmacistId: action.pharmacistId };

    case "HYDRATE_SECURE_MESSAGES": {
      const kept = state.entries.filter(
        (entry) => entry.kind === "service_card" || entry.kind === "system_note",
      );
      const entries = [...action.messages, ...kept].sort((a, b) => a.at - b.at);
      return { ...state, entries };
    }

    case "RECEIVE_PHARMACY_MESSAGE": {
      // Realtime can deliver the same event twice; the id keeps it single.
      if (hasEntry(state, action.id)) return state;
      const message: PharmacyMessageEntry = {
        kind: "pharmacy_message",
        id: action.id,
        at: action.at,
        text: action.text,
        authorName: action.authorName,
      };
      return { ...state, entries: [...state.entries, message] };
    }

    case "REQUEST_SENDING":
    case "REQUEST_SENT":
    case "REQUEST_FAILED":
    case "REQUEST_RETRY":
    case "RESTORE_CARD":
      // Handled by chatReducer before a card step ever sees them.
      return state;

    default: {
      const exhaustive: never = action;
      return exhaustive;
    }
  }
}

export function canSend(state: ChatState): boolean {
  return state.selectedService !== null || state.draftText.trim().length > 0;
}

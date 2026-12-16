/**
 * The patient's refill steps.
 *
 * Answers live on the open card in memory. Nothing here writes to the
 * database, and a discarded card takes these answers with it.
 */

export const MAX_PRESCRIPTIONS = 12;
export const MAX_PRESCRIPTION_LENGTH = 120;
export const MAX_PHONE_LENGTH = 40;
export const MAX_ADDRESS_LENGTH = 300;
export const MAX_NOTES_LENGTH = 400;

export type RefillKind = "name" | "number";
export type RefillFulfillment = "pickup" | "delivery";
export type RefillStep = "medications" | "fulfillment" | "delivery" | "confirmed";

export interface RefillPrescription {
  readonly id: string;
  readonly kind: RefillKind;
  readonly value: string;
}

export interface RefillDelivery {
  readonly phone: string;
  readonly address: string;
  readonly notes: string;
}

export interface RefillState {
  readonly step: RefillStep;
  readonly prescriptions: readonly RefillPrescription[];
  readonly fulfillment: RefillFulfillment | null;
  readonly delivery: RefillDelivery;
  readonly deliveryConfirmed: boolean;
}

export function initialRefillState(): RefillState {
  return {
    step: "medications",
    prescriptions: [],
    fulfillment: null,
    delivery: { phone: "", address: "", notes: "" },
    deliveryConfirmed: false,
  };
}

export function normalizeLine(value: string, max: number): string {
  return value.trim().replace(/\s+/g, " ").slice(0, max);
}

export function addPrescription(state: RefillState, prescription: RefillPrescription): RefillState | null {
  if (state.step !== "medications") return null;
  if (state.prescriptions.length >= MAX_PRESCRIPTIONS) return null;
  if (state.prescriptions.some((item) => item.id === prescription.id)) return null;
  if (prescription.kind !== "name" && prescription.kind !== "number") return null;
  const value = normalizeLine(prescription.value, MAX_PRESCRIPTION_LENGTH);
  if (value.length === 0) return null;
  return { ...state, prescriptions: [...state.prescriptions, { ...prescription, value }] };
}

export function removePrescription(state: RefillState, prescriptionId: string): RefillState | null {
  if (state.step !== "medications") return null;
  if (!state.prescriptions.some((item) => item.id === prescriptionId)) return null;
  return { ...state, prescriptions: state.prescriptions.filter((item) => item.id !== prescriptionId) };
}

export function sendPrescriptions(state: RefillState): RefillState | null {
  if (state.step !== "medications" || state.prescriptions.length === 0) return null;
  return { ...state, step: "fulfillment", fulfillment: null, deliveryConfirmed: false };
}

/** Returns to the prescription list and clears the later choice. */
export function editPrescriptions(state: RefillState): RefillState | null {
  if (state.step === "medications") return null;
  return { ...state, step: "medications", fulfillment: null, deliveryConfirmed: false };
}

function keepOrSaved(current: string, saved: string, max: number): string {
  return current.length > 0 ? current : normalizeLine(saved, max);
}

export function chooseFulfillment(
  state: RefillState,
  fulfillment: RefillFulfillment,
  saved: RefillDelivery,
): RefillState | null {
  if (fulfillment !== "pickup" && fulfillment !== "delivery") return null;
  if (state.step === "fulfillment") {
    if (state.fulfillment === fulfillment) return null;
    return { ...state, fulfillment };
  }
  const openChoice =
    (state.fulfillment === "pickup" && state.step === "confirmed") ||
    (state.step === "delivery" && !state.deliveryConfirmed);
  if (!openChoice || state.fulfillment === fulfillment) return null;
  return advanceFulfillment({ ...state, step: "fulfillment", fulfillment }, saved);
}

/** Pickup submits this card. Delivery opens the last card. */
export function advanceFulfillment(state: RefillState, saved: RefillDelivery): RefillState | null {
  if (state.step !== "fulfillment") return null;
  if (state.fulfillment === "pickup") {
    return { ...state, step: "confirmed", deliveryConfirmed: false };
  }
  if (state.fulfillment !== "delivery") return null;
  return {
    ...state,
    step: "delivery",
    deliveryConfirmed: false,
    delivery: {
      phone: keepOrSaved(state.delivery.phone, saved.phone, MAX_PHONE_LENGTH),
      address: keepOrSaved(state.delivery.address, saved.address, MAX_ADDRESS_LENGTH),
      notes: keepOrSaved(state.delivery.notes, saved.notes, MAX_NOTES_LENGTH),
    },
  };
}

function clip(value: string, max: number): string {
  return value.slice(0, max);
}

export function updateDelivery(state: RefillState, delivery: RefillDelivery): RefillState | null {
  if (state.step !== "delivery" || state.deliveryConfirmed) return null;
  return {
    ...state,
    delivery: {
      phone: clip(delivery.phone, MAX_PHONE_LENGTH),
      address: clip(delivery.address, MAX_ADDRESS_LENGTH),
      notes: clip(delivery.notes, MAX_NOTES_LENGTH),
    },
  };
}

export function confirmDelivery(state: RefillState): RefillState | null {
  if (state.step !== "delivery" || state.fulfillment !== "delivery") return null;
  const phone = normalizeLine(state.delivery.phone, MAX_PHONE_LENGTH);
  const address = normalizeLine(state.delivery.address, MAX_ADDRESS_LENGTH);
  if (phone.length === 0 || address.length === 0) return null;
  return {
    ...state,
    step: "confirmed",
    deliveryConfirmed: true,
    delivery: {
      phone,
      address,
      notes: normalizeLine(state.delivery.notes, MAX_NOTES_LENGTH),
    },
  };
}

export function editDelivery(state: RefillState): RefillState | null {
  if (state.fulfillment !== "delivery" || !state.deliveryConfirmed) return null;
  return { ...state, step: "delivery", deliveryConfirmed: false };
}

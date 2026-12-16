/**
 * The patient's transfer steps.
 *
 * One source is active at a time: the full profile, prescription numbers, or
 * medication names. The other pharmacy is either a name they search, or the
 * details they type. Answers stay on the open card until a real request exists.
 */

import {
  MAX_ADDRESS_LENGTH,
  MAX_NOTES_LENGTH,
  MAX_PHONE_LENGTH,
  MAX_PRESCRIPTION_LENGTH,
  MAX_PRESCRIPTIONS,
  normalizeLine,
  type RefillDelivery,
  type RefillFulfillment,
} from "./refill";

export const MAX_PHARMACY_NAME_LENGTH = 120;

export type TransferSource = "profile" | "number" | "name";
export type TransferPharmacyMode = "search" | "details";
export type TransferStep = "source" | "pharmacy" | "fulfillment" | "delivery" | "confirmed";

export interface TransferItem {
  readonly id: string;
  readonly value: string;
}

export interface TransferPharmacy {
  readonly name: string;
  readonly phone: string;
  readonly address: string;
}

export interface TransferState {
  readonly step: TransferStep;
  readonly source: TransferSource | null;
  readonly items: readonly TransferItem[];
  readonly pharmacyMode: TransferPharmacyMode | null;
  readonly pharmacy: TransferPharmacy;
  readonly fulfillment: RefillFulfillment | null;
  readonly delivery: RefillDelivery;
  readonly deliveryConfirmed: boolean;
}

const emptyPharmacy: TransferPharmacy = { name: "", phone: "", address: "" };

export function initialTransferState(): TransferState {
  return {
    step: "source",
    source: null,
    items: [],
    pharmacyMode: null,
    pharmacy: emptyPharmacy,
    fulfillment: null,
    delivery: { phone: "", address: "", notes: "" },
    deliveryConfirmed: false,
  };
}

export function chooseSource(state: TransferState, source: TransferSource): TransferState | null {
  if (state.step !== "source") return null;
  if (source !== "profile" && source !== "number" && source !== "name") return null;
  if (state.source === source) return null;
  return { ...state, source, items: [] };
}

export function addTransferItem(state: TransferState, item: TransferItem): TransferState | null {
  if (state.step !== "source") return null;
  if (state.source !== "name" && state.source !== "number") return null;
  if (state.items.length >= MAX_PRESCRIPTIONS) return null;
  if (state.items.some((existing) => existing.id === item.id)) return null;
  const value = normalizeLine(item.value, MAX_PRESCRIPTION_LENGTH);
  if (value.length === 0) return null;
  return { ...state, items: [...state.items, { id: item.id, value }] };
}

export function removeTransferItem(state: TransferState, itemId: string): TransferState | null {
  if (state.step !== "source") return null;
  if (!state.items.some((item) => item.id === itemId)) return null;
  return { ...state, items: state.items.filter((item) => item.id !== itemId) };
}

export function sendSource(state: TransferState): TransferState | null {
  if (state.step !== "source" || state.source === null) return null;
  if (state.source !== "profile" && state.items.length === 0) return null;
  return { ...state, step: "pharmacy" };
}

/** Returns to the source choice and clears the later pickup or delivery choice. */
export function editSource(state: TransferState): TransferState | null {
  if (state.step === "source") return null;
  return { ...state, step: "source", fulfillment: null, deliveryConfirmed: false };
}

export function choosePharmacyMode(state: TransferState, mode: TransferPharmacyMode): TransferState | null {
  if (state.step !== "pharmacy") return null;
  if (mode !== "search" && mode !== "details") return null;
  if (state.pharmacyMode === mode) return null;
  if (mode === "search") {
    return {
      ...state,
      pharmacyMode: "search",
      pharmacy: { name: state.pharmacy.name, phone: "", address: "" },
    };
  }
  return { ...state, pharmacyMode: "details" };
}

function clip(value: string, max: number): string {
  return value.slice(0, max);
}

export function updatePharmacy(state: TransferState, pharmacy: TransferPharmacy): TransferState | null {
  if (state.step !== "pharmacy") return null;
  return {
    ...state,
    pharmacy: {
      name: clip(pharmacy.name, MAX_PHARMACY_NAME_LENGTH),
      phone: clip(pharmacy.phone, MAX_PHONE_LENGTH),
      address: clip(pharmacy.address, MAX_ADDRESS_LENGTH),
    },
  };
}

export function sendPharmacy(state: TransferState): TransferState | null {
  if (state.step !== "pharmacy" || state.pharmacyMode === null) return null;
  const name = normalizeLine(state.pharmacy.name, MAX_PHARMACY_NAME_LENGTH);
  if (name.length === 0) return null;
  if (state.pharmacyMode === "search") {
    return {
      ...state,
      step: "fulfillment",
      fulfillment: null,
      deliveryConfirmed: false,
      pharmacy: { name, phone: "", address: "" },
    };
  }
  const phone = normalizeLine(state.pharmacy.phone, MAX_PHONE_LENGTH);
  const address = normalizeLine(state.pharmacy.address, MAX_ADDRESS_LENGTH);
  if (phone.length === 0 || address.length === 0) return null;
  return {
    ...state,
    step: "fulfillment",
    fulfillment: null,
    deliveryConfirmed: false,
    pharmacy: { name, phone, address },
  };
}

export function editPharmacy(state: TransferState): TransferState | null {
  if (state.step === "source" || state.step === "pharmacy") return null;
  return { ...state, step: "pharmacy", fulfillment: null, deliveryConfirmed: false };
}

function keepOrSaved(current: string, saved: string, max: number): string {
  return current.length > 0 ? current : normalizeLine(saved, max);
}

export function chooseTransferFulfillment(
  state: TransferState,
  fulfillment: RefillFulfillment,
  saved: RefillDelivery,
): TransferState | null {
  if (fulfillment !== "pickup" && fulfillment !== "delivery") return null;
  if (state.step === "fulfillment") {
    if (state.fulfillment === fulfillment) return null;
    return { ...state, fulfillment };
  }
  const openChoice =
    (state.fulfillment === "pickup" && state.step === "confirmed") ||
    (state.step === "delivery" && !state.deliveryConfirmed);
  if (!openChoice || state.fulfillment === fulfillment) return null;
  return advanceTransferFulfillment({ ...state, step: "fulfillment", fulfillment }, saved);
}

/** Pickup submits this card. Delivery opens the last card. */
export function advanceTransferFulfillment(state: TransferState, saved: RefillDelivery): TransferState | null {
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

export function updateTransferDelivery(state: TransferState, delivery: RefillDelivery): TransferState | null {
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

export function confirmTransferDelivery(state: TransferState): TransferState | null {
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

export function editTransferDelivery(state: TransferState): TransferState | null {
  if (state.fulfillment !== "delivery" || !state.deliveryConfirmed) return null;
  return { ...state, step: "delivery", deliveryConfirmed: false };
}

/**
 * Upload a prescription.
 *
 * The patient chooses one: a new medication or a renewal. Then they either
 * upload a file or take a picture. The picture itself stays in this tab.
 * Nothing here writes it to storage, and a discarded card takes it with it.
 */

import {
  MAX_ADDRESS_LENGTH,
  MAX_NOTES_LENGTH,
  MAX_PHONE_LENGTH,
  normalizeLine,
  type RefillDelivery,
  type RefillFulfillment,
} from "./refill";

export const MAX_PHOTO_BYTES = 8_000_000;
export const MAX_PHOTO_NAME_LENGTH = 180;

export type PrescriptionKind = "new" | "renewal";
export type PrescriptionPhotoMode = "upload" | "camera";
export type PrescriptionStep = "kind" | "photo" | "fulfillment" | "delivery" | "confirmed";

export interface PrescriptionPhoto {
  readonly name: string;
}

export interface PrescriptionState {
  readonly step: PrescriptionStep;
  readonly kind: PrescriptionKind | null;
  readonly photoMode: PrescriptionPhotoMode | null;
  readonly photo: PrescriptionPhoto | null;
  readonly fulfillment: RefillFulfillment | null;
  readonly delivery: RefillDelivery;
  readonly deliveryConfirmed: boolean;
}

export function initialPrescriptionState(): PrescriptionState {
  return {
    step: "kind",
    kind: null,
    photoMode: null,
    photo: null,
    fulfillment: null,
    delivery: { phone: "", address: "", notes: "" },
    deliveryConfirmed: false,
  };
}

export function choosePrescriptionKind(state: PrescriptionState, kind: PrescriptionKind): PrescriptionState | null {
  if (state.step !== "kind") return null;
  if (kind !== "new" && kind !== "renewal") return null;
  if (state.kind === kind) return null;
  return { ...state, kind };
}

export function sendPrescriptionKind(state: PrescriptionState): PrescriptionState | null {
  if (state.step !== "kind" || state.kind === null) return null;
  return { ...state, step: "photo" };
}

export function editPrescriptionKind(state: PrescriptionState): PrescriptionState | null {
  if (state.step === "kind") return null;
  return { ...state, step: "kind", fulfillment: null, deliveryConfirmed: false };
}

export function choosePhotoMode(state: PrescriptionState, mode: PrescriptionPhotoMode): PrescriptionState | null {
  if (state.step !== "photo") return null;
  if (mode !== "upload" && mode !== "camera") return null;
  if (state.photoMode === mode) return null;
  return { ...state, photoMode: mode, photo: null };
}

export function acceptPhoto(
  mode: PrescriptionPhotoMode,
  file: { name: string; type: string; size: number },
): boolean {
  if (file.size <= 0 || file.size > MAX_PHOTO_BYTES) return false;
  const type = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  const image = type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif|gif)$/.test(name);
  const pdf = type === "application/pdf" || name.endsWith(".pdf");
  if (mode === "camera") return image;
  return image || pdf;
}

export function attachPhoto(state: PrescriptionState, name: string): PrescriptionState | null {
  if (state.step !== "photo" || state.photoMode === null) return null;
  const trimmed = normalizeLine(name, MAX_PHOTO_NAME_LENGTH);
  if (trimmed.length === 0) return null;
  return { ...state, photo: { name: trimmed } };
}

export function sendPhoto(state: PrescriptionState): PrescriptionState | null {
  if (state.step !== "photo" || state.photoMode === null || state.photo === null) return null;
  return { ...state, step: "fulfillment", fulfillment: null, deliveryConfirmed: false };
}

export function editPhoto(state: PrescriptionState): PrescriptionState | null {
  if (state.step === "kind" || state.step === "photo") return null;
  return { ...state, step: "photo", fulfillment: null, deliveryConfirmed: false };
}

function clip(value: string, max: number): string {
  return value.slice(0, max);
}

function keepOrSaved(current: string, saved: string, max: number): string {
  return current.length > 0 ? current : normalizeLine(saved, max);
}

export function choosePrescriptionFulfillment(
  state: PrescriptionState,
  fulfillment: RefillFulfillment,
  saved: RefillDelivery,
): PrescriptionState | null {
  if (fulfillment !== "pickup" && fulfillment !== "delivery") return null;
  if (state.step === "fulfillment") {
    if (state.fulfillment === fulfillment) return null;
    return { ...state, fulfillment };
  }
  const openChoice =
    (state.fulfillment === "pickup" && state.step === "confirmed") ||
    (state.step === "delivery" && !state.deliveryConfirmed);
  if (!openChoice || state.fulfillment === fulfillment) return null;
  return advancePrescriptionFulfillment({ ...state, step: "fulfillment", fulfillment }, saved);
}

/** Pickup submits this card. Delivery opens the last card. */
export function advancePrescriptionFulfillment(
  state: PrescriptionState,
  saved: RefillDelivery,
): PrescriptionState | null {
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

export function updatePrescriptionDelivery(state: PrescriptionState, delivery: RefillDelivery): PrescriptionState | null {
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

export function confirmPrescriptionDelivery(state: PrescriptionState): PrescriptionState | null {
  if (state.step !== "delivery" || state.fulfillment !== "delivery") return null;
  const phone = normalizeLine(state.delivery.phone, MAX_PHONE_LENGTH);
  const address = normalizeLine(state.delivery.address, MAX_ADDRESS_LENGTH);
  if (phone.length === 0 || address.length === 0) return null;
  return {
    ...state,
    step: "confirmed",
    deliveryConfirmed: true,
    delivery: { phone, address, notes: normalizeLine(state.delivery.notes, MAX_NOTES_LENGTH) },
  };
}

export function editPrescriptionDelivery(state: PrescriptionState): PrescriptionState | null {
  if (state.fulfillment !== "delivery" || !state.deliveryConfirmed) return null;
  return { ...state, step: "delivery", deliveryConfirmed: false };
}

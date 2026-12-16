/**
 * Stable service identifiers. These strings are persisted in the database and
 * referenced by every state machine, so they must never be renamed.
 */
export const SERVICE_IDS = [
  "REFILL",
  "ASK_PHARMACIST",
  "NEW_PRESCRIPTION",
  "TRANSFER",
  "NEW_MEDICATION",
  "SHOP",
  "VACCINE",
  "MINOR_AILMENT",
  "VIDEO_CALL",
  "COPAY",
  "MEDICATION_PICKUP",
] as const;

export type ServiceId = (typeof SERVICE_IDS)[number];

/**
 * `implemented` means the patient can use the service.
 * Everything else opens a clearly labelled development placeholder so the
 * prototype can never look like a working clinical submission.
 * A form can be implemented before a pharmacy submission exists. Refill,
 * transfer, uploading a prescription, a minor ailment choice, and the OTC
 * search stay on this device until a real request is created. Booking a
 * vaccine opens the shared booking page.
 */
export type ServiceBuildState = "implemented" | "not_built";

export interface ServiceDefinition {
  readonly id: ServiceId;
  /** Short label used on the composer chip and in the service menu. */
  readonly label: string;
  /** One line explaining the service in the menu. */
  readonly summary: string;
  /** Inline icon key resolved by ServiceIcon. */
  readonly icon: IconKey;
  readonly buildState: ServiceBuildState;
}

export type IconKey =
  | "svcRefill"
  | "svcUpload"
  | "svcTransfer"
  | "svcQuestion"
  | "svcAsk"
  | "svcVaccine"
  | "svcAilment"
  | "svcVideo"
  | "svcCoverage"
  | "svcShop"
  | "svcReturn"
  | "refill"
  | "chat"
  | "camera"
  | "transfer"
  | "question"
  | "cart"
  | "syringe"
  | "clipboard"
  | "video"
  | "coverage"
  | "return";

export const SERVICES: Readonly<Record<ServiceId, ServiceDefinition>> = {
  REFILL: {
    id: "REFILL",
    label: "Refill prescription",
    summary: "Reorder medications you already take",
    icon: "svcRefill",
    buildState: "implemented",
  },
  NEW_PRESCRIPTION: {
    id: "NEW_PRESCRIPTION",
    label: "Upload a prescription",
    summary: "A photo of a new medication or a renewal",
    icon: "svcUpload",
    buildState: "implemented",
  },
  TRANSFER: {
    id: "TRANSFER",
    label: "Transfer prescription",
    summary: "Move a prescription from another pharmacy",
    icon: "svcTransfer",
    buildState: "implemented",
  },
  NEW_MEDICATION: {
    id: "NEW_MEDICATION",
    label: "Medication question",
    summary: "Ask about a new or existing medication",
    icon: "svcQuestion",
    buildState: "not_built",
  },
  ASK_PHARMACIST: {
    id: "ASK_PHARMACIST",
    label: "Ask a pharmacist",
    summary: "Message a pharmacist directly",
    icon: "svcAsk",
    buildState: "not_built",
  },
  VACCINE: {
    id: "VACCINE",
    label: "Book a vaccine",
    summary: "Join a vial pool or book a clinic day",
    icon: "svcVaccine",
    buildState: "implemented",
  },
  MINOR_AILMENT: {
    id: "MINOR_AILMENT",
    label: "Minor ailment",
    summary: "Choose a condition a pharmacist can assess",
    icon: "svcAilment",
    buildState: "implemented",
  },
  VIDEO_CALL: {
    id: "VIDEO_CALL",
    label: "Video consultation",
    summary: "Speak to a pharmacist by video",
    icon: "svcVideo",
    buildState: "implemented",
  },
  COPAY: {
    id: "COPAY",
    label: "Coverage and co-payment",
    summary: "Help with insurance and program coverage",
    icon: "svcCoverage",
    buildState: "not_built",
  },
  SHOP: {
    id: "SHOP",
    label: "OTC",
    summary: "Search products from the pharmacy shop",
    icon: "svcShop",
    buildState: "implemented",
  },
  MEDICATION_PICKUP: {
    id: "MEDICATION_PICKUP",
    label: "Unused medication",
    summary: "Drop off or arrange pickup of unused medication",
    icon: "svcReturn",
    buildState: "not_built",
  },
};

/** Menu order shown to patients. Every service is present at launch. */
export const SERVICE_MENU_ORDER: readonly ServiceId[] = [
  "REFILL",
  "NEW_PRESCRIPTION",
  "TRANSFER",
  "NEW_MEDICATION",
  "ASK_PHARMACIST",
  "VACCINE",
  "MINOR_AILMENT",
  "VIDEO_CALL",
  "COPAY",
  "SHOP",
  "MEDICATION_PICKUP",
];

export function getService(id: ServiceId): ServiceDefinition {
  return SERVICES[id];
}

export function isServiceId(value: string): value is ServiceId {
  return (SERVICE_IDS as readonly string[]).includes(value);
}

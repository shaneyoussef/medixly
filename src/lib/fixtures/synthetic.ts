/**
 * SYNTHETIC DEVELOPMENT DATA ONLY.
 *
 * Nothing in this file is real patient or staff information. It exists so the
 * chat shell can be demonstrated before Supabase auth and clinical persistence
 * are wired up (build section C). It must never be imported by production
 * server code.
 */

export type PharmacistAvailability = "available" | "busy" | "offline";

export interface SyntheticPharmacist {
  readonly id: string;
  readonly displayName: string;
  readonly credential: string;
  readonly initials: string;
  readonly availability: PharmacistAvailability;
}

/**
 * One pharmacist today. Patients therefore have nobody to choose between, so
 * the chat shows who they are rather than offering a picker. The selector
 * returns as soon as a second pharmacist exists.
 */
export const SYNTHETIC_PHARMACISTS: readonly SyntheticPharmacist[] = [
  {
    id: "staff_demo_1",
    displayName: "Sara Demo",
    credential: "Pharmacist, RPh",
    initials: "SD",
    availability: "available",
  },
];

export const SYNTHETIC_PHARMACY = {
  name: "Old Park Pharmacy",
  /** Development placeholder. Real details come from configuration later. */
  phone: "+1-555-0100",
  province: "Ontario",
} as const;

export function findPharmacist(id: string | null): SyntheticPharmacist | null {
  if (!id) return null;
  return SYNTHETIC_PHARMACISTS.find((pharmacist) => pharmacist.id === id) ?? null;
}

export function firstAvailablePharmacist(): SyntheticPharmacist | null {
  return SYNTHETIC_PHARMACISTS.find((p) => p.availability === "available") ?? null;
}

/** With a single pharmacist there is nothing to choose, so nothing is offered. */
export function patientCanChoosePharmacist(): boolean {
  return SYNTHETIC_PHARMACISTS.length > 1;
}

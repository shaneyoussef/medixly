import type { ClinicSchedule, ClinicSession, VaccineBookState, VaccineRecord } from "./types";

/**
 * Same development pharmacy as the rest of the app. The street is blank until
 * the pharmacy enters one.
 */
export const VACCINE_PHARMACY = {
  name: "Old Park Pharmacy",
  phone: "+1-555-0100",
  address: "",
  timezone: "America/Toronto",
} as const;

function session(id: string, startTime: string, endTime: string): ClinicSession {
  return { id, startTime, endTime };
}

function day(enabled: boolean, sessions: ClinicSession[]): ClinicSchedule[keyof ClinicSchedule] {
  return { enabled, sessions };
}

/** Opening clinic week. The pharmacist can change every day. */
export function defaultSchedule(): ClinicSchedule {
  return {
    monday: day(true, [session("mon-1", "11:00 AM", "1:00 PM")]),
    tuesday: day(true, [session("tue-1", "11:00 AM", "1:00 PM"), session("tue-2", "3:00 PM", "6:00 PM")]),
    wednesday: day(true, [
      session("wed-1", "9:00 AM", "12:00 PM"),
      session("wed-2", "2:00 PM", "5:00 PM"),
      session("wed-3", "6:00 PM", "8:00 PM"),
    ]),
    thursday: day(false, []),
    friday: day(true, [session("fri-1", "11:00 AM", "1:00 PM"), session("fri-2", "3:00 PM", "6:00 PM")]),
    saturday: day(false, []),
    sunday: day(false, []),
  };
}

function vaccine(
  id: string,
  name: string,
  model: VaccineRecord["model"],
  group: VaccineRecord["group"],
  dosesPerVial: number,
  stock: { vials?: number; doses?: number; perDay?: number; available?: boolean },
): VaccineRecord {
  return {
    id,
    name,
    model,
    group,
    dosesPerVial,
    available: stock.available ?? true,
    vialCount: stock.vials ?? 0,
    usedVials: 0,
    totalDoses: stock.doses ?? 0,
    usedDoses: 0,
    dosesPerClinicDay: stock.perDay ?? 0,
  };
}

export function defaultVaccines(): VaccineRecord[] {
  return [
    vaccine("pfizer-vial", "Pfizer (Vial)", "pool", "covid", 6, { vials: 5 }),
    vaccine("moderna-vial", "Moderna (Vial)", "pool", "covid", 5, { vials: 3 }),
    vaccine("pfizer-prefilled", "Pfizer (Pre-filled)", "direct", "covid", 1, {
      doses: 0,
      perDay: 5,
      available: false,
    }),
    vaccine("moderna-prefilled", "Moderna (Pre-filled)", "direct", "covid", 1, {
      doses: 0,
      perDay: 5,
      available: false,
    }),
    vaccine("flu-standard", "Flu Standard Dose", "direct", "flu", 1, { doses: 100, perDay: 20 }),
    vaccine("flu-high-dose", "Flu High Dose (Senior 65+)", "direct", "flu", 1, { doses: 50, perDay: 10 }),
  ];
}

export function createInitialVaccineState(): VaccineBookState {
  return {
    vaccines: defaultVaccines(),
    entries: [],
    groups: [],
    bookings: [],
    waitlist: [],
    schedule: defaultSchedule(),
    notices: [],
    calendar: [],
  };
}

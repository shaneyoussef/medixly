/**
 * What the chat's vaccine card shows. The same shape comes from the database
 * (the patient's own session) and from the local preview book.
 */

export interface ChatVaccineDay {
  readonly date: string;
  readonly open: number;
  readonly hours: string;
}

export interface ChatVaccine {
  readonly code: string;
  readonly name: string;
  readonly model: "pool" | "direct";
  readonly group: "covid" | "flu";
  readonly dosesPerVial: number;
  readonly requiresSenior: boolean;
  readonly poolCount: number;
  readonly waitlist: boolean;
  readonly days: readonly ChatVaccineDay[];
}

export interface MyPoolPlace {
  readonly token: string;
  readonly vaccine: string;
  readonly status: "in-pool" | "proposed" | "confirmed";
  readonly position: number | null;
  readonly poolCount: number;
  readonly capacity: number;
  readonly clinicDate: string | null;
  readonly hours: string | null;
  readonly respondBy: string | null;
}

export interface MyVaccineBooking {
  readonly token: string;
  readonly vaccine: string;
  readonly confirmation: string;
  readonly clinicDate: string;
  readonly hours: string;
}

export interface MyWaitlistPlace {
  readonly token: string;
  readonly vaccine: string;
}

export interface MyVaccines {
  readonly pool: readonly MyPoolPlace[];
  readonly bookings: readonly MyVaccineBooking[];
  readonly waitlist: readonly MyWaitlistPlace[];
}

export interface VaccineChatProfile {
  readonly name: string;
  readonly email: string;
  readonly phone: string;
}

export type VaccineChatMode = "database" | "preview" | "signed-out" | "unavailable";

export interface VaccineChatData {
  readonly mode: VaccineChatMode;
  readonly catalog: readonly ChatVaccine[];
  readonly mine: MyVaccines;
  readonly profile: VaccineChatProfile;
}

export type VaccineChatResult =
  | { readonly ok: true; readonly token?: string; readonly status?: string; readonly data: VaccineChatData }
  | { readonly ok: false; readonly error: string; readonly data: VaccineChatData };

export const NO_VACCINES: MyVaccines = { pool: [], bookings: [], waitlist: [] };

/** Fired on window after any vaccine change so every vaccine card refreshes. */
export const VACCINE_CHANGED_EVENT = "medixly:vaccine-changed";

export function hasVaccines(mine: MyVaccines): boolean {
  return mine.pool.length + mine.bookings.length + mine.waitlist.length > 0;
}

/** "Tuesday, September 29" — clinic days are plain calendar dates. */
export function clinicDayLabel(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

/** "Tue, Sep 29, 11:00 a.m." in the pharmacy's time zone. */
export function replyByLabel(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

/** "23 h 10 min left", or null once the time has passed. */
export function timeLeftLabel(iso: string, now: number): string | null {
  const minutes = Math.floor((Date.parse(iso) - now) / 60000);
  if (!Number.isFinite(minutes) || minutes <= 0) return null;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min left`;
  return rest === 0 ? `${hours} h left` : `${hours} h ${rest} min left`;
}

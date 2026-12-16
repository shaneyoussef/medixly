/**
 * Vaccine booking records.
 *
 * Pool vaccines (a multi-dose vial) collect patients until the vial is full,
 * then propose the soonest clinic day. Direct vaccines let the patient pick
 * a clinic day and confirm immediately. One booking is one person.
 */

export const WEEKDAYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;

export type Weekday = (typeof WEEKDAYS)[number];
export type BookingModel = "pool" | "direct";
export type PoolStatus = "in-pool" | "proposed" | "confirmed" | "declined" | "changed";
export type ResponseChoice = "confirm" | "decline" | "change";

export interface ClinicSession {
  readonly id: string;
  readonly startTime: string;
  readonly endTime: string;
}

export interface DaySchedule {
  readonly enabled: boolean;
  readonly sessions: readonly ClinicSession[];
}

export type ClinicSchedule = Readonly<Record<Weekday, DaySchedule>>;

export interface VaccineRecord {
  readonly id: string;
  readonly name: string;
  readonly model: BookingModel;
  readonly group: "covid" | "flu";
  readonly dosesPerVial: number;
  readonly available: boolean;
  readonly vialCount: number;
  readonly usedVials: number;
  readonly totalDoses: number;
  readonly usedDoses: number;
  readonly dosesPerClinicDay: number;
}

export interface PatientDetails {
  readonly name: string;
  readonly email: string;
  readonly phone: string;
  readonly consentGiven: boolean;
  /** Flu High Dose only: the patient confirms they are 65 or older. */
  readonly seniorConfirmed?: boolean;
}

export interface PoolEntry {
  readonly id: string;
  readonly token: string;
  readonly vaccineId: string;
  readonly patient: PatientDetails;
  readonly status: PoolStatus;
  readonly proposedDate?: string;
  readonly proposedAt?: string;
  readonly respondedAt?: string;
  readonly vialGroupId?: string;
  readonly createdAt: string;
}

export interface VialGroup {
  readonly id: string;
  readonly vaccineId: string;
  readonly vialNumber: number;
  readonly assignedDate: string;
  readonly capacity: number;
  readonly entryIds: readonly string[];
  readonly status: "proposed" | "confirmed" | "partial";
  readonly createdAt: string;
  readonly proposedAt: string;
}

export interface DirectBooking {
  readonly id: string;
  readonly token: string;
  readonly confirmationCode: string;
  readonly vaccineId: string;
  readonly bookedDate: string;
  readonly clinicHours: string;
  readonly patient: PatientDetails;
  readonly status: "confirmed";
  readonly createdAt: string;
}

export interface WaitlistEntry {
  readonly id: string;
  readonly token: string;
  readonly vaccineId: string;
  readonly patient: Pick<PatientDetails, "name" | "email" | "phone">;
  readonly status: "waiting" | "booked" | "removed";
  readonly createdAt: string;
  readonly notifiedAt?: string;
  readonly bookedAt?: string;
  readonly removedAt?: string;
}

export interface VaccineNotice {
  readonly id: string;
  readonly kind: string;
  readonly toEmail: string;
  readonly subject: string;
  readonly body: string;
  readonly createdAt: string;
  /** Saved for the pharmacy. Nothing in this system claims the letter was delivered. */
  readonly delivery: "saved";
}

export interface CalendarDay {
  readonly date: string;
  readonly summary: string;
  readonly description: string;
  readonly totalPatients: number;
  readonly updatedAt: string;
}

export interface VaccineBookState {
  readonly vaccines: readonly VaccineRecord[];
  readonly entries: readonly PoolEntry[];
  readonly groups: readonly VialGroup[];
  readonly bookings: readonly DirectBooking[];
  readonly waitlist: readonly WaitlistEntry[];
  readonly schedule: ClinicSchedule;
  readonly notices: readonly VaccineNotice[];
  readonly calendar: readonly CalendarDay[];
}

export interface AvailableDay {
  readonly date: string;
  readonly displayDate: string;
  readonly availableDoses: number;
  readonly hoursLabel: string;
}

export interface PublicVaccine {
  readonly id: string;
  readonly name: string;
  readonly model: BookingModel;
  readonly group: "covid" | "flu";
  readonly dosesPerVial: number;
  readonly poolCount: number;
  readonly poolCapacity: number;
  readonly moreNeeded: number;
  readonly waitlist: boolean;
  readonly days: readonly AvailableDay[];
}

export interface VaccineResult {
  readonly state: VaccineBookState;
  readonly ok: boolean;
  readonly error?: string;
  readonly notice?: VaccineNotice;
}

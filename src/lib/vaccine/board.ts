import { createInitialVaccineState } from "./catalog";
import { todayISO } from "./time";
import { WEEKDAYS } from "./types";

/** What the pharmacist's vaccine board shows. */

export interface BoardVaccine {
  readonly code: string;
  readonly name: string;
  readonly model: "pool" | "direct";
  readonly available: boolean;
  readonly dosesPerVial: number;
  readonly vialCount: number;
  readonly usedVials: number;
  readonly totalDoses: number;
  readonly usedDoses: number;
  readonly dosesPerClinicDay: number;
  readonly poolCount: number;
  readonly waitlistCount: number;
  readonly pool: readonly { id: string; name: string; phone: string; email: string; joinedAt: string }[];
}

export interface BoardVialPerson {
  readonly id: string;
  readonly name: string;
  readonly phone: string;
  readonly status: "proposed" | "confirmed";
  readonly respondBy: string | null;
  readonly attendance: "given" | "no-show" | null;
}

export interface BoardVial {
  readonly id: string;
  readonly vaccine: string;
  readonly vialNumber: number;
  readonly clinicDate: string;
  readonly hours: string;
  readonly capacity: number;
  readonly status: "proposed" | "ready" | "completed";
  readonly decision: "go" | null;
  readonly confirmed: number;
  readonly pending: number;
  readonly people: readonly BoardVialPerson[];
}

export interface BoardBooking {
  readonly id: string;
  readonly name: string;
  readonly phone: string;
  readonly vaccine: string;
  readonly clinicDate: string;
  readonly confirmation: string;
  readonly attendance: "given" | "no-show" | null;
}

export interface BoardDay {
  readonly weekday: number;
  readonly enabled: boolean;
  readonly sessions: readonly { starts: string; ends: string }[];
}

export interface VaccineBoard {
  readonly demo: boolean;
  readonly today: string;
  readonly vaccines: readonly BoardVaccine[];
  readonly vials: readonly BoardVial[];
  readonly bookings: readonly BoardBooking[];
  readonly waitlist: readonly { id: string; vaccine: string; name: string; phone: string; email: string; joinedAt: string; notifiedAt: string | null }[];
  readonly schedule: readonly BoardDay[];
  readonly email: { readonly connected: boolean; readonly waiting: number; readonly lastSent: string | null };
  readonly calendar: { readonly on: boolean; readonly createdAt: string | null; readonly lastFetched: string | null };
}

/** A vial with fewer confirmed than doses and nobody left to ask. */
export function isShortVial(vial: BoardVial): boolean {
  return vial.status === "ready" && vial.decision === null && vial.confirmed < vial.capacity;
}

export const WEEKDAY_LABELS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

/** "13:00" → "1:00 PM". */
export function timeLabel(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const suffix = h >= 12 ? "PM" : "AM";
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${suffix}`;
}

/** "11:00 AM" → "11:00" (the demo schedule is kept in 12-hour text). */
function to24(label: string): string {
  const match = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(label.trim());
  if (!match) return label;
  let hours = Number(match[1]) % 12;
  if (match[3].toUpperCase() === "PM") hours += 12;
  return `${String(hours).padStart(2, "0")}:${match[2]}`;
}

/** The demo pharmacy: stock and hours, nobody booked. */
export function demoBoard(now = new Date()): VaccineBoard {
  const state = createInitialVaccineState();
  return {
    demo: true,
    today: todayISO(now),
    vaccines: state.vaccines.map((v) => ({
      code: v.id,
      name: v.name,
      model: v.model,
      available: v.available,
      dosesPerVial: v.dosesPerVial,
      vialCount: v.vialCount,
      usedVials: v.usedVials,
      totalDoses: v.totalDoses,
      usedDoses: v.usedDoses,
      dosesPerClinicDay: v.dosesPerClinicDay,
      poolCount: 0,
      waitlistCount: 0,
      pool: [],
    })),
    vials: [],
    bookings: [],
    waitlist: [],
    schedule: WEEKDAYS.map((weekday, index) => ({
      weekday: index + 1,
      enabled: state.schedule[weekday].enabled,
      sessions: state.schedule[weekday].sessions.map((s) => ({ starts: to24(s.startTime), ends: to24(s.endTime) })),
    })),
    email: { connected: false, waiting: 0, lastSent: null },
    calendar: { on: false, createdAt: null, lastFetched: null },
  };
}

type Row = Record<string, unknown>;
const rows = (value: unknown): Row[] => (Array.isArray(value) ? (value as Row[]) : []);
const str = (value: unknown): string => (typeof value === "string" ? value : "");
const num = (value: unknown): number => (typeof value === "number" ? value : Number(value) || 0);
const optional = (value: unknown): string | null => (typeof value === "string" ? value : null);
const attendance = (value: unknown) => (value === "given" || value === "no-show" ? value : null);

export function toBoard(value: unknown): VaccineBoard {
  const data = (value ?? {}) as Row;
  const email = (data.email ?? {}) as Row;
  const calendar = (data.calendar ?? {}) as Row;
  return {
    demo: false,
    today: str(data.today),
    vaccines: rows(data.vaccines).map((v) => ({
      code: str(v.code),
      name: str(v.name),
      model: v.model === "pool" ? "pool" : "direct",
      available: v.available === true,
      dosesPerVial: num(v.doses_per_vial),
      vialCount: num(v.vial_count),
      usedVials: num(v.used_vials),
      totalDoses: num(v.total_doses),
      usedDoses: num(v.used_doses),
      dosesPerClinicDay: num(v.doses_per_clinic_day),
      poolCount: num(v.pool_count),
      waitlistCount: num(v.waitlist_count),
      pool: rows(v.pool).map((p) => ({ id: str(p.id), name: str(p.name), phone: str(p.phone), email: str(p.email), joinedAt: str(p.joined_at) })),
    })),
    vials: rows(data.vials).map((g) => ({
      id: str(g.id),
      vaccine: str(g.vaccine),
      vialNumber: num(g.vial_number),
      clinicDate: str(g.clinic_date),
      hours: str(g.hours),
      capacity: num(g.capacity),
      status: g.status === "ready" ? "ready" : g.status === "completed" ? "completed" : "proposed",
      decision: g.decision === "go" ? "go" : null,
      confirmed: num(g.confirmed),
      pending: num(g.pending),
      people: rows(g.people).map((p) => ({
        id: str(p.id),
        name: str(p.name),
        phone: str(p.phone),
        status: p.status === "confirmed" ? "confirmed" : "proposed",
        respondBy: optional(p.respond_by),
        attendance: attendance(p.attendance),
      })),
    })),
    bookings: rows(data.bookings).map((b) => ({
      id: str(b.id),
      name: str(b.name),
      phone: str(b.phone),
      vaccine: str(b.vaccine),
      clinicDate: str(b.clinic_date),
      confirmation: str(b.confirmation),
      attendance: attendance(b.attendance),
    })),
    waitlist: rows(data.waitlist).map((w) => ({
      id: str(w.id),
      vaccine: str(w.vaccine),
      name: str(w.name),
      phone: str(w.phone),
      email: str(w.email),
      joinedAt: str(w.joined_at),
      notifiedAt: optional(w.notified_at),
    })),
    schedule: rows(data.schedule).map((d) => ({
      weekday: num(d.weekday),
      enabled: d.enabled === true,
      sessions: rows(d.sessions).map((s) => ({ starts: str(s.starts), ends: str(s.ends) })),
    })),
    email: { connected: email.connected === true, waiting: num(email.waiting), lastSent: optional(email.last_sent) },
    calendar: { on: calendar.on === true, createdAt: optional(calendar.created_at), lastFetched: optional(calendar.last_fetched) },
  };
}

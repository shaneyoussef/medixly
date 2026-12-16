"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { createInitialVaccineState } from "./catalog";
import { clinicHoursLabel } from "./calendarText";
import {
  activePool,
  bookDirect,
  expireProposals,
  joinPool,
  joinWaitlist,
  removeWaitlist,
  respondToProposal,
  toPublicCatalog,
  type IdSource,
} from "./engine";
import { todayISO } from "./time";
import {
  NO_VACCINES,
  VACCINE_CHANGED_EVENT,
  type ChatVaccine,
  type MyVaccines,
  type VaccineChatData,
  type VaccineChatProfile,
  type VaccineChatResult,
} from "./chat";
import type { PatientDetails, VaccineBookState, VaccineResult } from "./types";

/**
 * The chat's vaccine card.
 *
 * Connected, every call runs as the signed-in patient: their own session, so
 * Row Level Security and the booking rules inside the database decide. Not
 * connected (the demo), the same booking engine runs on a book kept in this
 * browser, and nothing leaves the device.
 */

export type VaccineChatAction =
  | { kind: "join-pool"; code: string; patient: PatientDetails }
  | { kind: "book-day"; code: string; date: string; patient: PatientDetails }
  | { kind: "join-waitlist"; code: string; patient: PatientDetails }
  | { kind: "respond"; token: string; choice: "confirm" | "change" | "decline" }
  | { kind: "cancel-pool"; token: string }
  | { kind: "cancel-booking"; token: string }
  | { kind: "leave-waitlist"; token: string };

const EMPTY_PROFILE: VaccineChatProfile = { name: "", email: "", phone: "" };
const DEMO_BOOK_KEY = "medixly.vaccine.demoBook";

function empty(mode: VaccineChatData["mode"], profile = EMPTY_PROFILE): VaccineChatData {
  return { mode, catalog: [], mine: NO_VACCINES, profile };
}

export async function loadVaccineChat(): Promise<VaccineChatData> {
  const client = createSupabaseBrowserClient();
  if (!client) return demoData(readDemoBook(), new Date());
  const profile = await patientProfile(client);
  if (!profile) return empty("signed-out");
  return loadDatabase(client, profile);
}

export async function runVaccineAction(action: VaccineChatAction): Promise<VaccineChatResult> {
  const result = await runAction(action);
  if (result.ok && typeof window !== "undefined") window.dispatchEvent(new Event(VACCINE_CHANGED_EVENT));
  return result;
}

async function runAction(action: VaccineChatAction): Promise<VaccineChatResult> {
  const client = createSupabaseBrowserClient();
  if (!client) return runDemo(action);
  const profile = await patientProfile(client);
  if (!profile) {
    return { ok: false, error: "Your session has ended. Open the chat again to book.", data: empty("signed-out") };
  }
  const { data, error } = await callDatabase(client, action);
  const next = await loadDatabase(client, profile);
  if (error) return { ok: false, error: friendlyVaccineError(error), data: next };
  const result = (data ?? {}) as { token?: unknown; status?: unknown };
  return {
    ok: true,
    token: typeof result.token === "string" ? result.token : undefined,
    status: typeof result.status === "string" ? result.status : undefined,
    data: next,
  };
}

/** Database messages written for patients read as one plain sentence. */
export function friendlyVaccineError(error: { message?: string } | null): string {
  const message = error?.message ?? "";
  if (/^[A-Z][^\n]{3,160}[.!]$/.test(message)) return message;
  return "That could not be saved. Please try again.";
}

async function patientProfile(client: SupabaseClient): Promise<VaccineChatProfile | null> {
  const { data: auth } = await client.auth.getUser();
  const user = auth.user;
  if (!user) return null;
  const { data } = await client
    .from("patient_profile")
    .select("full_name, email, phone_e164")
    .eq("id", user.id)
    .maybeSingle();
  const metadata = user.user_metadata as { full_name?: unknown } | null;
  return {
    name: text(data?.full_name) || text(metadata?.full_name),
    email: text(data?.email) || text(user.email),
    phone: text(data?.phone_e164) || text(user.phone),
  };
}

async function loadDatabase(client: SupabaseClient, profile: VaccineChatProfile): Promise<VaccineChatData> {
  const [catalog, mine] = await Promise.all([client.rpc("vaccine_catalog"), client.rpc("vaccine_my_bookings")]);
  if (catalog.error || mine.error) return empty("unavailable", profile);
  return { mode: "database", catalog: toCatalog(catalog.data), mine: toMine(mine.data), profile };
}

function callDatabase(client: SupabaseClient, action: VaccineChatAction) {
  switch (action.kind) {
    case "join-pool":
      return client.rpc("vaccine_join_pool", {
        p_vaccine: action.code,
        p_name: action.patient.name,
        p_email: action.patient.email,
        p_phone: action.patient.phone,
        p_consent: action.patient.consentGiven,
      });
    case "book-day":
      return client.rpc("vaccine_book_direct", {
        p_vaccine: action.code,
        p_date: action.date,
        p_name: action.patient.name,
        p_email: action.patient.email,
        p_phone: action.patient.phone,
        p_consent: action.patient.consentGiven,
        p_senior_confirmed: action.patient.seniorConfirmed ?? false,
      });
    case "join-waitlist":
      return client.rpc("vaccine_join_waitlist", {
        p_vaccine: action.code,
        p_name: action.patient.name,
        p_email: action.patient.email,
        p_phone: action.patient.phone,
      });
    case "respond":
      return client.rpc("vaccine_respond", { p_token: action.token, p_choice: action.choice });
    case "cancel-pool":
      return client.rpc("vaccine_cancel_pool_entry", { p_token: action.token });
    case "cancel-booking":
      return client.rpc("vaccine_cancel_booking", { p_token: action.token });
    case "leave-waitlist":
      return client.rpc("vaccine_leave_waitlist", { p_token: action.token });
  }
}

// ---------------------------------------------------------------------------
// Demo: the booking engine on a book kept in this browser
// ---------------------------------------------------------------------------

let memoryBook: VaccineBookState | null = null;

const ids: IdSource = {
  next: () =>
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `local_${Date.now()}_${Math.random().toString(16).slice(2)}`,
};

function readDemoBook(): VaccineBookState {
  let book = memoryBook;
  try {
    const saved = window.localStorage.getItem(DEMO_BOOK_KEY);
    const parsed = saved ? (JSON.parse(saved) as VaccineBookState) : null;
    if (parsed && Array.isArray(parsed.vaccines)) book = parsed;
  } catch {
    // Private windows can refuse storage; the book then lives in memory.
  }
  return expireProposals(book ?? createInitialVaccineState(), new Date(), ids);
}

function writeDemoBook(state: VaccineBookState): void {
  memoryBook = state;
  try {
    window.localStorage.setItem(DEMO_BOOK_KEY, JSON.stringify(state));
  } catch {
    // Memory copy above is enough for this visit.
  }
}

/** Tests start from a fresh demo book. */
export function resetDemoVaccineBook(): void {
  memoryBook = null;
  try {
    window.localStorage.removeItem(DEMO_BOOK_KEY);
  } catch {
    // Nothing stored.
  }
}

function runDemo(action: VaccineChatAction): VaccineChatResult {
  const now = new Date();
  const state = readDemoBook();
  const result = demoMutation(action, state, now);
  if (typeof result === "string") return { ok: false, error: result, data: demoData(state, now) };
  if (!result.ok) {
    return { ok: false, error: result.error ?? "That could not be saved.", data: demoData(state, now) };
  }
  writeDemoBook(result.state);
  return { ok: true, token: newToken(state, result.state), data: demoData(result.state, now) };
}

function demoMutation(action: VaccineChatAction, state: VaccineBookState, now: Date): VaccineResult | string {
  switch (action.kind) {
    case "join-pool":
      return joinPool(state, { vaccineId: action.code, patient: action.patient, now, ids });
    case "book-day":
      return bookDirect(state, { vaccineId: action.code, isoDate: action.date, patient: action.patient, now, ids });
    case "join-waitlist":
      return joinWaitlist(state, { vaccineId: action.code, patient: action.patient, now, ids });
    case "respond":
      return respondToProposal(state, { token: action.token, response: action.choice, now, ids });
    case "leave-waitlist":
      return removeWaitlist(state, { token: action.token, now });
    case "cancel-pool":
    case "cancel-booking":
      return "Cancelling works once the pharmacy is connected. In this demo, call the pharmacy.";
  }
}

function newToken(before: VaccineBookState, after: VaccineBookState): string | undefined {
  const known = new Set([
    ...before.entries.map((item) => item.token),
    ...before.bookings.map((item) => item.token),
    ...before.waitlist.map((item) => item.token),
  ]);
  return [...after.entries, ...after.bookings, ...after.waitlist].find((item) => !known.has(item.token))?.token;
}

/** Everything in the demo book was booked from this browser, so it is all "mine". */
function demoData(state: VaccineBookState, now: Date): VaccineChatData {
  const today = todayISO(now);
  const vaccineName = (id: string) => state.vaccines.find((item) => item.id === id)?.name ?? "Vaccine";
  const catalog: ChatVaccine[] = toPublicCatalog(state, now).map((vaccine) => ({
    code: vaccine.id,
    name: vaccine.name,
    model: vaccine.model,
    group: vaccine.group,
    dosesPerVial: vaccine.dosesPerVial,
    requiresSenior: vaccine.id === "flu-high-dose",
    poolCount: vaccine.poolCount,
    waitlist: vaccine.waitlist,
    days: vaccine.days.map((day) => ({ date: day.date, open: day.availableDoses, hours: day.hoursLabel })),
  }));
  const mine: MyVaccines = {
    pool: state.entries
      .filter(
        (entry) =>
          entry.status === "in-pool" ||
          entry.status === "proposed" ||
          (entry.status === "confirmed" && (entry.proposedDate ?? "") >= today),
      )
      .map((entry) => {
        const line = activePool(state, entry.vaccineId);
        const index = line.findIndex((item) => item.id === entry.id);
        const dated = entry.status !== "in-pool" && entry.proposedDate ? entry.proposedDate : null;
        return {
          token: entry.token,
          vaccine: vaccineName(entry.vaccineId),
          status: entry.status as "in-pool" | "proposed" | "confirmed",
          position: index >= 0 ? index + 1 : null,
          poolCount: line.length,
          capacity: state.vaccines.find((item) => item.id === entry.vaccineId)?.dosesPerVial ?? 0,
          clinicDate: dated,
          hours: dated ? clinicHoursLabel(state, dated) : null,
          respondBy:
            entry.status === "proposed" && entry.proposedAt
              ? new Date(Date.parse(entry.proposedAt) + 24 * 3600 * 1000).toISOString()
              : null,
        };
      }),
    bookings: state.bookings
      .filter((booking) => booking.bookedDate >= today)
      .map((booking) => ({
        token: booking.token,
        vaccine: vaccineName(booking.vaccineId),
        confirmation: booking.confirmationCode,
        clinicDate: booking.bookedDate,
        hours: booking.clinicHours,
      })),
    waitlist: state.waitlist
      .filter((item) => item.status === "waiting")
      .map((item) => ({ token: item.token, vaccine: vaccineName(item.vaccineId) })),
  };
  return { mode: "preview", catalog, mine, profile: EMPTY_PROFILE };
}

// ---------------------------------------------------------------------------
// Database rows → card shapes
// ---------------------------------------------------------------------------

export function toCatalog(value: unknown): ChatVaccine[] {
  if (!Array.isArray(value)) return [];
  return (value as Record<string, unknown>[]).map((row) => ({
    code: text(row.code),
    name: text(row.name),
    model: row.model === "pool" ? "pool" : "direct",
    group: row.group === "covid" ? "covid" : "flu",
    dosesPerVial: Number(row.doses_per_vial) || 1,
    requiresSenior: row.requires_senior === true,
    poolCount: Number(row.pool_count) || 0,
    waitlist: row.waitlist === true,
    days: Array.isArray(row.days)
      ? (row.days as Record<string, unknown>[]).map((day) => ({
          date: text(day.date),
          open: Number(day.open) || 0,
          hours: text(day.hours),
        }))
      : [],
  }));
}

export function toMine(value: unknown): MyVaccines {
  const data = (value ?? {}) as { pool?: unknown; bookings?: unknown; waitlist?: unknown };
  const rows = (list: unknown) => (Array.isArray(list) ? (list as Record<string, unknown>[]) : []);
  return {
    pool: rows(data.pool).map((row) => ({
      token: text(row.token),
      vaccine: text(row.vaccine),
      status: row.status === "proposed" ? "proposed" : row.status === "confirmed" ? "confirmed" : "in-pool",
      position: typeof row.position === "number" ? row.position : null,
      poolCount: Number(row.pool_count) || 0,
      capacity: Number(row.capacity) || 0,
      clinicDate: typeof row.clinic_date === "string" ? row.clinic_date : null,
      hours: typeof row.hours === "string" ? row.hours : null,
      respondBy: typeof row.respond_by === "string" ? row.respond_by : null,
    })),
    bookings: rows(data.bookings).map((row) => ({
      token: text(row.token),
      vaccine: text(row.vaccine),
      confirmation: text(row.confirmation),
      clinicDate: text(row.clinic_date),
      hours: text(row.hours),
    })),
    waitlist: rows(data.waitlist).map((row) => ({ token: text(row.token), vaccine: text(row.vaccine) })),
  };
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

import { VACCINE_PHARMACY } from "./catalog";
import { displayDate, weekdayOf } from "./time";
import type { CalendarDay, ClinicSession, VaccineBookState } from "./types";

function hoursLabel(sessions: readonly ClinicSession[]): string {
  if (sessions.length === 0) return "Hours not set";
  return sessions.map((session) => `${session.startTime} - ${session.endTime}`).join(" | ");
}

export function clinicHoursLabel(state: VaccineBookState, isoDate: string): string {
  const day = state.schedule[weekdayOf(isoDate)];
  if (!day.enabled) return "Closed";
  return hoursLabel(day.sessions);
}

interface CalendarPatient {
  readonly name: string;
  readonly email: string;
  readonly phone: string;
  readonly status: "confirmed" | "pending" | "declined";
}

export function buildCalendarDay(state: VaccineBookState, isoDate: string, updatedAt: string): CalendarDay | null {
  const sections: { name: string; patients: CalendarPatient[] }[] = [];

  for (const vaccine of state.vaccines) {
    const patients: CalendarPatient[] = [];
    if (vaccine.model === "pool") {
      for (const entry of state.entries) {
        if (entry.vaccineId !== vaccine.id || entry.proposedDate !== isoDate) continue;
        if (entry.status !== "proposed" && entry.status !== "confirmed" && entry.status !== "declined") continue;
        patients.push({
          name: entry.patient.name,
          email: entry.patient.email,
          phone: entry.patient.phone,
          status: entry.status === "proposed" ? "pending" : entry.status,
        });
      }
    } else {
      for (const booking of state.bookings) {
        if (booking.vaccineId !== vaccine.id || booking.bookedDate !== isoDate) continue;
        patients.push({
          name: booking.patient.name,
          email: booking.patient.email,
          phone: booking.patient.phone,
          status: "confirmed",
        });
      }
    }
    if (patients.length > 0) sections.push({ name: vaccine.name, patients });
  }

  if (sections.length === 0) {
    return null;
  }

  const active = sections.reduce(
    (sum, section) => sum + section.patients.filter((patient) => patient.status !== "declined").length,
    0,
  );
  const hours = clinicHoursLabel(state, isoDate);
  const body = sections
    .map((section) => {
      const listed = section.patients.filter((patient) => patient.status !== "declined");
      const declined = section.patients.filter((patient) => patient.status === "declined");
      const lines = listed.map((patient, index) => {
        const mark = patient.status === "confirmed" ? "Confirmed" : "Pending";
        return `${index + 1}. ${patient.name} (${mark})\n   ${patient.email}\n   ${patient.phone}`;
      });
      const declinedLines = declined.map((patient) => `${patient.name} (declined)`);
      return [
        section.name.toUpperCase(),
        `${listed.length} patients`,
        ...lines,
        ...(declinedLines.length > 0 ? ["Declined:", ...declinedLines] : []),
      ].join("\n");
    })
    .join("\n\n");

  const description = [
    `Vaccine clinic — ${displayDate(isoDate)}`,
    VACCINE_PHARMACY.name,
    `Clinic hours: ${hours}`,
    `Patients still expected: ${active}`,
    "",
    body,
    "",
    "Patients may arrive during clinic hours and are seen in order of arrival.",
    "Confirmed means they accepted the day. Pending means they have not answered yet.",
    `Last updated: ${updatedAt}`,
  ].join("\n");

  return {
    date: isoDate,
    summary: `Vaccine clinic — ${active} patients`,
    description,
    totalPatients: active,
    updatedAt,
  };
}

export function withCalendarDay(state: VaccineBookState, isoDate: string, updatedAt: string): VaccineBookState {
  const next = buildCalendarDay(state, isoDate, updatedAt);
  const rest = state.calendar.filter((day) => day.date !== isoDate);
  return { ...state, calendar: next ? [...rest, next] : rest };
}

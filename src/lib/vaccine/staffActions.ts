"use server";

import { requireClinicalStaff } from "@/lib/staff/access";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { demoBoard, toBoard, type BoardDay, type VaccineBoard } from "./board";

/**
 * The pharmacist's vaccine board. Every call runs as the signed-in
 * pharmacist, so the database checks who they are; nothing here needs the
 * server's secret key. The demo shows the stock and hours and changes nothing.
 */

export type BoardResult = { ok: true; board: VaccineBoard; link?: string } | { ok: false; error: string };

const DEMO_REFUSAL = "The demo changes nothing. Connect the account service to manage vaccines.";

async function staffClient() {
  const member = await requireClinicalStaff();
  if (member.isDemo) return null;
  return createSupabaseServerClient();
}

function friendly(error: { message?: string } | null): string {
  const message = error?.message ?? "";
  if (/^[A-Z][^\n]{3,160}[.!]$/.test(message)) return message;
  return "That could not be saved. Please try again.";
}

export async function loadVaccineBoard(): Promise<VaccineBoard | { error: string }> {
  const client = await staffClient();
  if (!client) return demoBoard();
  const { data, error } = await client.rpc("vaccine_staff_board");
  if (error) return { error: friendly(error) };
  return toBoard(data);
}

async function change(run: (client: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>) => PromiseLike<{ data: unknown; error: { message?: string } | null }>): Promise<BoardResult> {
  const client = await staffClient();
  if (!client) return { ok: false, error: DEMO_REFUSAL };
  const result = await run(client);
  if (result.error) return { ok: false, error: friendly(result.error) };
  const next = await client.rpc("vaccine_staff_board");
  if (next.error) return { ok: false, error: friendly(next.error) };
  return { ok: true, board: toBoard(next.data), link: typeof result.data === "string" ? result.data : undefined };
}

export async function saveVaccineStock(input: {
  code: string;
  available: boolean;
  vialCount: number;
  totalDoses: number;
  dosesPerClinicDay: number;
}): Promise<BoardResult> {
  return change((client) =>
    client.rpc("vaccine_set_stock", {
      p_vaccine: input.code,
      p_available: input.available,
      p_vial_count: Math.trunc(input.vialCount),
      p_total_doses: Math.trunc(input.totalDoses),
      p_doses_per_day: Math.trunc(input.dosesPerClinicDay),
    }),
  );
}

export async function saveClinicHours(days: readonly BoardDay[]): Promise<BoardResult> {
  const valid = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (days.length !== 7) return { ok: false, error: "The clinic week is incomplete." };
  for (const day of days) {
    for (const session of day.sessions) {
      if (!valid.test(session.starts) || !valid.test(session.ends)) return { ok: false, error: "Use times like 11:00." };
      if (session.starts >= session.ends) return { ok: false, error: "Each session must end after it starts." };
    }
  }
  return change((client) => client.rpc("vaccine_set_schedule", { p_days: days }));
}

export async function decideVial(vialId: string, choice: "go" | "move"): Promise<BoardResult> {
  return change((client) => client.rpc("vaccine_decide_vial", { p_group: vialId, p_choice: choice }));
}

export async function recordAttendance(kind: "pool" | "booking", id: string, value: "given" | "no-show"): Promise<BoardResult> {
  return change((client) => client.rpc("vaccine_record_attendance", { p_kind: kind, p_id: id, p_attendance: value }));
}

export async function makeCalendarLink(): Promise<BoardResult> {
  return change((client) => client.rpc("vaccine_calendar_link"));
}

export async function turnOffCalendarLink(): Promise<BoardResult> {
  return change((client) => client.rpc("vaccine_calendar_off"));
}

import { withCalendarDay, clinicHoursLabel } from "./calendarText";
import {
  changedLetter,
  confirmedLetter,
  declinedLetter,
  directBookedLetter,
  joinedPoolLetter,
  proposalLetter,
  timeoutLetter,
  waitlistAvailableLetter,
  waitlistJoinedLetter,
} from "./messages";
import { addDays, displayDate, hoursSince, todayISO, weekdayOf } from "./time";
import type {
  AvailableDay,
  ClinicSchedule,
  ClinicSession,
  PatientDetails,
  PoolEntry,
  PublicVaccine,
  ResponseChoice,
  VaccineBookState,
  VaccineNotice,
  VaccineRecord,
  VaccineResult,
  VialGroup,
  WaitlistEntry,
} from "./types";
import { WEEKDAYS } from "./types";

const NOTICE_LIMIT = 200;
const DAY_HORIZON = 14;
const RESPONSE_HOURS = 24;

export interface IdSource {
  next(): string;
}

export function sequentialIds(prefix = "id"): IdSource {
  let n = 0;
  return { next: () => `${prefix}-${++n}` };
}

function fail(state: VaccineBookState, error: string): VaccineResult {
  return { state, ok: false, error };
}

function ok(state: VaccineBookState, notice?: VaccineNotice): VaccineResult {
  return { state, ok: true, notice };
}

export function normalizePatient(input: PatientDetails, requireConsent: boolean): PatientDetails | string {
  const name = input.name.trim().replace(/\s+/g, " ");
  const email = input.email.trim().toLowerCase();
  const phone = input.phone.trim().replace(/\s+/g, " ");
  const digits = phone.replace(/\D/g, "");
  if (name.length < 1 || name.length > 120) return "Enter your name.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return "Enter an email address.";
  if (digits.length < 10 || digits.length > 15) return "Enter a phone number.";
  if (requireConsent && !input.consentGiven) return "Consent is required before booking.";
  return { name, email, phone, consentGiven: input.consentGiven };
}

function vaccineOf(state: VaccineBookState, vaccineId: string): VaccineRecord | undefined {
  return state.vaccines.find((vaccine) => vaccine.id === vaccineId);
}

function replaceVaccine(state: VaccineBookState, vaccine: VaccineRecord): VaccineBookState {
  return { ...state, vaccines: state.vaccines.map((item) => (item.id === vaccine.id ? vaccine : item)) };
}

export function activePool(state: VaccineBookState, vaccineId: string): PoolEntry[] {
  return state.entries
    .filter((entry) => entry.vaccineId === vaccineId && entry.status === "in-pool" && !entry.vialGroupId)
    .slice()
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

export function vialsRemaining(vaccine: VaccineRecord): number {
  return Math.max(vaccine.vialCount - vaccine.usedVials, 0);
}

export function dosesRemaining(vaccine: VaccineRecord): number {
  return Math.max(vaccine.totalDoses - vaccine.usedDoses, 0);
}

export function dosesBookedForDay(state: VaccineBookState, vaccineId: string, isoDate: string): number {
  return state.bookings.filter((booking) => booking.vaccineId === vaccineId && booking.bookedDate === isoDate).length;
}

export function availableDays(state: VaccineBookState, vaccineId: string, now: Date): AvailableDay[] {
  const vaccine = vaccineOf(state, vaccineId);
  if (!vaccine || vaccine.model !== "direct" || !vaccine.available) return [];
  const remaining = dosesRemaining(vaccine);
  if (remaining <= 0) return [];
  const start = todayISO(now);
  const days: AvailableDay[] = [];
  for (let offset = 0; offset < DAY_HORIZON; offset += 1) {
    const date = addDays(start, offset);
    const schedule = state.schedule[weekdayOf(date)];
    if (!schedule.enabled || schedule.sessions.length === 0) continue;
    const open = Math.min(vaccine.dosesPerClinicDay - dosesBookedForDay(state, vaccineId, date), remaining);
    if (open <= 0) continue;
    days.push({
      date,
      displayDate: displayDate(date),
      availableDoses: open,
      hoursLabel: clinicHoursLabel(state, date),
    });
  }
  return days;
}

export function needsWaitlist(state: VaccineBookState, vaccineId: string, now: Date): boolean {
  const vaccine = vaccineOf(state, vaccineId);
  if (!vaccine || !vaccine.available) return true;
  if (vaccine.model === "pool") return vialsRemaining(vaccine) <= 0;
  if (dosesRemaining(vaccine) <= 0) return true;
  return availableDays(state, vaccineId, now).length === 0;
}

export function soonestClinicDay(state: VaccineBookState, now: Date): string | null {
  const start = todayISO(now);
  for (let offset = 0; offset < 21; offset += 1) {
    const date = addDays(start, offset);
    const schedule = state.schedule[weekdayOf(date)];
    if (schedule.enabled && schedule.sessions.length > 0) return date;
  }
  return null;
}

function pushNotice(state: VaccineBookState, notice: VaccineNotice): VaccineBookState {
  const notices = [...state.notices, notice].slice(-NOTICE_LIMIT);
  return { ...state, notices };
}

function makeNotice(
  ids: IdSource,
  now: Date,
  kind: string,
  email: string,
  letter: { subject: string; body: string },
): VaccineNotice {
  return {
    id: ids.next(),
    kind,
    toEmail: email,
    subject: letter.subject,
    body: letter.body,
    createdAt: now.toISOString(),
    delivery: "saved",
  };
}

function markWaitlistBooked(state: VaccineBookState, vaccineId: string, email: string, now: Date): VaccineBookState {
  return {
    ...state,
    waitlist: state.waitlist.map((entry) =>
      entry.vaccineId === vaccineId && entry.patient.email === email && entry.status === "waiting"
        ? { ...entry, status: "booked", bookedAt: now.toISOString() }
        : entry,
    ),
  };
}

function groupStatus(state: VaccineBookState, group: VialGroup): VialGroup["status"] {
  const members = group.entryIds
    .map((id) => state.entries.find((entry) => entry.id === id))
    .filter((entry): entry is PoolEntry => Boolean(entry));
  const pending = members.some((entry) => entry.status === "proposed");
  if (pending) return "proposed";
  const confirmed = members.some((entry) => entry.status === "confirmed");
  const left = members.some((entry) => entry.status === "declined" || entry.status === "changed");
  if (confirmed && !left) return "confirmed";
  return "partial";
}

function refreshGroup(state: VaccineBookState, groupId: string): VaccineBookState {
  return {
    ...state,
    groups: state.groups.map((group) => (group.id === groupId ? { ...group, status: groupStatus(state, group) } : group)),
  };
}

function proposeGroup(
  state: VaccineBookState,
  vaccine: VaccineRecord,
  selected: readonly PoolEntry[],
  isoDate: string,
  now: Date,
  ids: IdSource,
): { state: VaccineBookState; notices: VaccineNotice[] } {
  const group: VialGroup = {
    id: ids.next(),
    vaccineId: vaccine.id,
    vialNumber: state.groups.filter((item) => item.vaccineId === vaccine.id).length + 1,
    assignedDate: isoDate,
    capacity: vaccine.dosesPerVial,
    entryIds: selected.map((entry) => entry.id),
    status: "proposed",
    createdAt: now.toISOString(),
    proposedAt: now.toISOString(),
  };
  const selectedIds = new Set(selected.map((entry) => entry.id));
  const hours = clinicHoursLabel(state, isoDate);
  let next: VaccineBookState = {
    ...state,
    groups: [...state.groups, group],
    entries: state.entries.map((entry) =>
      selectedIds.has(entry.id)
        ? {
            ...entry,
            status: "proposed",
            proposedDate: isoDate,
            proposedAt: now.toISOString(),
            vialGroupId: group.id,
          }
        : entry,
    ),
    vaccines: state.vaccines.map((item) =>
      item.id === vaccine.id ? { ...item, usedVials: item.usedVials + 1 } : item,
    ),
  };
  const notices: VaccineNotice[] = [];
  for (const entry of selected) {
    const notice = makeNotice(
      ids,
      now,
      "proposal",
      entry.patient.email,
      proposalLetter(entry.patient, vaccine, isoDate, hours),
    );
    notices.push(notice);
    next = pushNotice(next, notice);
  }
  next = withCalendarDay(next, isoDate, now.toISOString());
  return { state: next, notices };
}

function hasOpenProposal(state: VaccineBookState, vaccineId: string): boolean {
  return state.groups.some((group) => group.vaccineId === vaccineId && group.status === "proposed");
}

function fillPools(state: VaccineBookState, now: Date, ids: IdSource, vaccineId?: string): VaccineBookState {
  let next = state;
  const targets = next.vaccines.filter((vaccine) => vaccine.model === "pool" && (!vaccineId || vaccine.id === vaccineId));
  for (const vaccine of targets) {
    if (!vaccine.available || hasOpenProposal(next, vaccine.id)) continue;
    const date = soonestClinicDay(next, now);
    const current = vaccineOf(next, vaccine.id);
    if (!date || !current || vialsRemaining(current) <= 0) continue;
    const pool = activePool(next, vaccine.id);
    if (pool.length < current.dosesPerVial) continue;
    next = proposeGroup(next, current, pool.slice(0, current.dosesPerVial), date, now, ids).state;
  }
  return next;
}

export function joinPool(
  state: VaccineBookState,
  input: { vaccineId: string; patient: PatientDetails; now: Date; ids: IdSource },
): VaccineResult {
  const vaccine = vaccineOf(state, input.vaccineId);
  if (!vaccine || vaccine.model !== "pool") return fail(state, "Choose a vial vaccine.");
  const patient = normalizePatient(input.patient, true);
  if (typeof patient === "string") return fail(state, patient);
  if (needsWaitlist(state, vaccine.id, input.now)) {
    return fail(state, "This vaccine is on the waitlist.");
  }
  const entry: PoolEntry = {
    id: input.ids.next(),
    token: input.ids.next(),
    vaccineId: vaccine.id,
    patient,
    status: "in-pool",
    createdAt: input.now.toISOString(),
  };
  let next = markWaitlistBooked({ ...state, entries: [...state.entries, entry] }, vaccine.id, patient.email, input.now);
  next = fillPools(next, input.now, input.ids, vaccine.id);
  const saved = next.entries.find((item) => item.id === entry.id);
  const current = vaccineOf(next, vaccine.id) ?? vaccine;
  if (saved?.status === "proposed") {
    const existing = [...next.notices]
      .reverse()
      .find((item) => item.kind === "proposal" && item.toEmail === patient.email);
    return ok(next, existing);
  }
  const notice = makeNotice(
    input.ids,
    input.now,
    "joined-pool",
    patient.email,
    joinedPoolLetter(patient, current, activePool(next, vaccine.id).length),
  );
  return ok(pushNotice(next, notice), notice);
}

function replacementFor(state: VaccineBookState, vaccineId: string, excludeIds: ReadonlySet<string>): PoolEntry | undefined {
  return activePool(state, vaccineId).find((entry) => !excludeIds.has(entry.id));
}

function addReplacement(
  state: VaccineBookState,
  group: VialGroup,
  replacement: PoolEntry,
  now: Date,
  ids: IdSource,
): VaccineBookState {
  const vaccine = vaccineOf(state, group.vaccineId);
  if (!vaccine) return state;
  let next: VaccineBookState = {
    ...state,
    groups: state.groups.map((item) =>
      item.id === group.id ? { ...item, entryIds: [...item.entryIds, replacement.id] } : item,
    ),
    entries: state.entries.map((entry) =>
      entry.id === replacement.id
        ? {
            ...entry,
            status: "proposed",
            proposedDate: group.assignedDate,
            proposedAt: now.toISOString(),
            vialGroupId: group.id,
          }
        : entry,
    ),
  };
  const notice = makeNotice(
    ids,
    now,
    "proposal",
    replacement.patient.email,
    proposalLetter(replacement.patient, vaccine, group.assignedDate, clinicHoursLabel(next, group.assignedDate)),
  );
  next = pushNotice(next, notice);
  return withCalendarDay(next, group.assignedDate, now.toISOString());
}

export function respondToProposal(
  state: VaccineBookState,
  input: { token: string; response: ResponseChoice; now: Date; ids: IdSource; quietDecline?: boolean },
): VaccineResult {
  const entry = state.entries.find((item) => item.token === input.token);
  if (!entry || entry.status !== "proposed" || !entry.vialGroupId || !entry.proposedDate) {
    return fail(state, "This response link is not active.");
  }
  const group = state.groups.find((item) => item.id === entry.vialGroupId);
  const vaccine = vaccineOf(state, entry.vaccineId);
  if (!group || !vaccine) return fail(state, "This response link is not active.");
  const respondedAt = input.now.toISOString();

  if (input.response === "confirm") {
    let next: VaccineBookState = {
      ...state,
      entries: state.entries.map((item) =>
        item.id === entry.id ? { ...item, status: "confirmed", respondedAt } : item,
      ),
    };
    next = refreshGroup(next, group.id);
    next = withCalendarDay(next, group.assignedDate, respondedAt);
    const notice = makeNotice(
      input.ids,
      input.now,
      "confirmed",
      entry.patient.email,
      confirmedLetter(entry.patient, vaccine, group.assignedDate, clinicHoursLabel(next, group.assignedDate)),
    );
    return ok(pushNotice(next, notice), notice);
  }

  const status = input.response === "decline" ? "declined" : "changed";
  let next: VaccineBookState = {
    ...state,
    entries: state.entries.map((item) => (item.id === entry.id ? { ...item, status, respondedAt } : item)),
  };
  const exclude = new Set<string>([entry.id]);
  if (input.response === "change") {
    const moved: PoolEntry = {
      ...entry,
      id: input.ids.next(),
      token: input.ids.next(),
      status: "in-pool",
      proposedDate: undefined,
      proposedAt: undefined,
      respondedAt: undefined,
      vialGroupId: undefined,
      createdAt: respondedAt,
    };
    exclude.add(moved.id);
    next = { ...next, entries: [...next.entries, moved] };
  }
  const replacement = replacementFor(next, vaccine.id, exclude);
  if (replacement) next = addReplacement(next, group, replacement, input.now, input.ids);
  next = refreshGroup(next, group.id);
  next = withCalendarDay(next, group.assignedDate, respondedAt);
  next = fillPools(next, input.now, input.ids, vaccine.id);

  if (input.quietDecline) return ok(next);
  const poolCount = activePool(next, vaccine.id).length;
  const letter =
    input.response === "decline"
      ? declinedLetter(entry.patient, vaccine)
      : changedLetter(entry.patient, vaccine, poolCount);
  const notice = makeNotice(input.ids, input.now, status, entry.patient.email, letter);
  return ok(pushNotice(next, notice), notice);
}

export function expireProposals(state: VaccineBookState, now: Date, ids: IdSource): VaccineBookState {
  let next = state;
  const due = next.entries.filter(
    (entry) => entry.status === "proposed" && entry.proposedAt && hoursSince(entry.proposedAt, now) >= RESPONSE_HOURS,
  );
  for (const entry of due) {
    const vaccine = vaccineOf(next, entry.vaccineId);
    const result = respondToProposal(next, { token: entry.token, response: "decline", now, ids, quietDecline: true });
    next = result.state;
    if (result.ok && vaccine) {
      next = pushNotice(next, makeNotice(ids, now, "timeout", entry.patient.email, timeoutLetter(entry.patient, vaccine)));
    }
  }
  return next;
}

export function bookDirect(
  state: VaccineBookState,
  input: { vaccineId: string; isoDate: string; patient: PatientDetails; now: Date; ids: IdSource },
): VaccineResult {
  const vaccine = vaccineOf(state, input.vaccineId);
  if (!vaccine || vaccine.model !== "direct") return fail(state, "Choose a walk-in vaccine.");
  const patient = normalizePatient(input.patient, true);
  if (typeof patient === "string") return fail(state, patient);
  const day = availableDays(state, vaccine.id, input.now).find((item) => item.date === input.isoDate);
  if (!day) return fail(state, "No doses are left for that day. Choose another day.");
  const booking = {
    id: input.ids.next(),
    token: input.ids.next(),
    confirmationCode: confirmationCode(vaccine.id, input.ids.next()),
    vaccineId: vaccine.id,
    bookedDate: input.isoDate,
    clinicHours: day.hoursLabel,
    patient,
    status: "confirmed" as const,
    createdAt: input.now.toISOString(),
  };
  let next: VaccineBookState = {
    ...state,
    bookings: [...state.bookings, booking],
    vaccines: state.vaccines.map((item) =>
      item.id === vaccine.id ? { ...item, usedDoses: item.usedDoses + 1 } : item,
    ),
  };
  next = markWaitlistBooked(next, vaccine.id, patient.email, input.now);
  next = withCalendarDay(next, input.isoDate, input.now.toISOString());
  const notice = makeNotice(
    input.ids,
    input.now,
    "booked",
    patient.email,
    directBookedLetter(patient, vaccine, input.isoDate, day.hoursLabel, booking.confirmationCode),
  );
  return ok(pushNotice(next, notice), notice);
}

function confirmationCode(vaccineId: string, seed: string): string {
  const prefix = vaccineId.replace(/[^a-z]/gi, "").slice(0, 3).toUpperCase();
  const suffix = seed.replace(/[^a-z0-9]/gi, "").slice(-4).toUpperCase().padStart(4, "X");
  return `${prefix}-${suffix}`;
}

export function joinWaitlist(
  state: VaccineBookState,
  input: { vaccineId: string; patient: PatientDetails; now: Date; ids: IdSource },
): VaccineResult {
  const vaccine = vaccineOf(state, input.vaccineId);
  if (!vaccine) return fail(state, "Choose a vaccine.");
  const patient = normalizePatient({ ...input.patient, consentGiven: true }, false);
  if (typeof patient === "string") return fail(state, patient);
  if (!needsWaitlist(state, vaccine.id, input.now)) return fail(state, "This vaccine can be booked now.");
  const already = state.waitlist.some(
    (entry) => entry.vaccineId === vaccine.id && entry.patient.email === patient.email && entry.status === "waiting",
  );
  if (already) return fail(state, "You are already on this waitlist.");
  const entry: WaitlistEntry = {
    id: input.ids.next(),
    token: input.ids.next(),
    vaccineId: vaccine.id,
    patient: { name: patient.name, email: patient.email, phone: patient.phone },
    status: "waiting",
    createdAt: input.now.toISOString(),
  };
  const notice = makeNotice(input.ids, input.now, "waitlist", patient.email, waitlistJoinedLetter(patient, vaccine));
  return ok(pushNotice({ ...state, waitlist: [...state.waitlist, entry] }, notice), notice);
}

export function removeWaitlist(
  state: VaccineBookState,
  input: { token: string; now: Date },
): VaccineResult {
  const entry = state.waitlist.find((item) => item.token === input.token && item.status === "waiting");
  if (!entry) return fail(state, "This waitlist link is not active.");
  return ok({
    ...state,
    waitlist: state.waitlist.map((item) =>
      item.id === entry.id ? { ...item, status: "removed", removedAt: input.now.toISOString() } : item,
    ),
  });
}

function notifyWaiting(state: VaccineBookState, vaccine: VaccineRecord, now: Date, ids: IdSource): VaccineBookState {
  let next = state;
  next = {
    ...next,
    waitlist: next.waitlist.map((entry) =>
      entry.vaccineId === vaccine.id && entry.status === "waiting"
        ? { ...entry, notifiedAt: now.toISOString() }
        : entry,
    ),
  };
  for (const entry of state.waitlist.filter((item) => item.vaccineId === vaccine.id && item.status === "waiting")) {
    next = pushNotice(
      next,
      makeNotice(ids, now, "waitlist-open", entry.patient.email, waitlistAvailableLetter(entry.patient, vaccine)),
    );
  }
  return next;
}

export function updateVaccine(
  state: VaccineBookState,
  input: {
    vaccineId: string;
    now: Date;
    ids: IdSource;
    available?: boolean;
    vialCount?: number;
    totalDoses?: number;
    dosesPerClinicDay?: number;
  },
): VaccineResult {
  const vaccine = vaccineOf(state, input.vaccineId);
  if (!vaccine) return fail(state, "That vaccine is not on the list.");
  const wasClosed = needsWaitlist(state, vaccine.id, input.now);
  let nextVaccine = vaccine;
  if (input.available !== undefined) nextVaccine = { ...nextVaccine, available: input.available };
  if (input.vialCount !== undefined) {
    if (!Number.isInteger(input.vialCount) || input.vialCount < vaccine.usedVials || input.vialCount > 500) {
      return fail(state, "Vial stock cannot be lower than the vials already opened.");
    }
    nextVaccine = { ...nextVaccine, vialCount: input.vialCount };
  }
  if (input.totalDoses !== undefined) {
    if (!Number.isInteger(input.totalDoses) || input.totalDoses < vaccine.usedDoses || input.totalDoses > 10000) {
      return fail(state, "Dose stock cannot be lower than the doses already booked.");
    }
    nextVaccine = { ...nextVaccine, totalDoses: input.totalDoses };
  }
  if (input.dosesPerClinicDay !== undefined) {
    if (!Number.isInteger(input.dosesPerClinicDay) || input.dosesPerClinicDay < 0 || input.dosesPerClinicDay > 500) {
      return fail(state, "Enter a daily dose limit.");
    }
    nextVaccine = { ...nextVaccine, dosesPerClinicDay: input.dosesPerClinicDay };
  }
  let next = replaceVaccine(state, nextVaccine);
  const stockIncreased =
    nextVaccine.vialCount > vaccine.vialCount ||
    nextVaccine.totalDoses > vaccine.totalDoses ||
    nextVaccine.dosesPerClinicDay > vaccine.dosesPerClinicDay ||
    (!vaccine.available && nextVaccine.available);
  next = fillPools(next, input.now, input.ids, vaccine.id);
  const openNow = !needsWaitlist(next, vaccine.id, input.now);
  if (stockIncreased && openNow && wasClosed) next = notifyWaiting(next, nextVaccine, input.now, input.ids);
  else if (stockIncreased && openNow && state.waitlist.some((entry) => entry.vaccineId === vaccine.id && entry.status === "waiting")) {
    next = notifyWaiting(next, vaccineOf(next, vaccine.id) ?? nextVaccine, input.now, input.ids);
  }
  return ok(next);
}

function validSession(session: ClinicSession): boolean {
  return session.id.trim().length > 0 && session.startTime.trim().length > 0 && session.endTime.trim().length > 0;
}

export function updateSchedule(
  state: VaccineBookState,
  input: { schedule: ClinicSchedule; now: Date; ids: IdSource },
): VaccineResult {
  for (const weekday of WEEKDAYS) {
    const day = input.schedule[weekday];
    if (!day || !Array.isArray(day.sessions)) return fail(state, "The clinic week is incomplete.");
    if (day.enabled && day.sessions.length === 0) return fail(state, "An open day needs at least one clinic session.");
    if (day.sessions.some((session) => !validSession(session))) return fail(state, "Each session needs a start and an end.");
  }
  const before = new Map(state.vaccines.filter((vaccine) => vaccine.model === "direct").map((vaccine) => [vaccine.id, availableDays(state, vaccine.id, input.now).length]));
  let next: VaccineBookState = { ...state, schedule: input.schedule };
  next = fillPools(next, input.now, input.ids);
  for (const vaccine of next.vaccines) {
    if (vaccine.model !== "direct") continue;
    const after = availableDays(next, vaccine.id, input.now).length;
    if (after > (before.get(vaccine.id) ?? 0) && next.waitlist.some((entry) => entry.vaccineId === vaccine.id && entry.status === "waiting")) {
      next = notifyWaiting(next, vaccine, input.now, input.ids);
    }
  }
  return ok(next);
}

export function toPublicCatalog(state: VaccineBookState, now: Date): PublicVaccine[] {
  return state.vaccines.map((vaccine) => {
    const poolCount = activePool(state, vaccine.id).length;
    const waitlist = needsWaitlist(state, vaccine.id, now);
    return {
      id: vaccine.id,
      name: vaccine.name,
      model: vaccine.model,
      group: vaccine.group,
      dosesPerVial: vaccine.dosesPerVial,
      poolCount,
      poolCapacity: vaccine.dosesPerVial,
      moreNeeded: Math.max(vaccine.dosesPerVial - poolCount, 0),
      waitlist,
      days: vaccine.model === "direct" && !waitlist ? availableDays(state, vaccine.id, now) : [],
    };
  });
}

export function poolProgress(state: VaccineBookState, vaccineId: string): { count: number; capacity: number } {
  const vaccine = vaccineOf(state, vaccineId);
  return { count: activePool(state, vaccineId).length, capacity: vaccine?.dosesPerVial ?? 0 };
}

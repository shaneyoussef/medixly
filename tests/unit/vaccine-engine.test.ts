import { describe, expect, it } from "vitest";
import { createInitialVaccineState } from "@/lib/vaccine/catalog";
import {
  activePool,
  bookDirect,
  expireProposals,
  joinPool,
  joinWaitlist,
  respondToProposal,
  sequentialIds,
  soonestClinicDay,
  updateVaccine,
} from "@/lib/vaccine/engine";
import type { PatientDetails, VaccineBookState } from "@/lib/vaccine/types";

const now = new Date("2026-09-24T16:00:00.000Z");

function person(name: string, email: string): PatientDetails {
  return { name, email, phone: "613 555 0142", consentGiven: true };
}

function fillPfizer(count: number): { state: VaccineBookState; lastEmail: string } {
  let state = createInitialVaccineState();
  const ids = sequentialIds("pfizer");
  let lastEmail = "";
  for (let index = 0; index < count; index += 1) {
    lastEmail = `person${index}@example.test`;
    const result = joinPool(state, {
      vaccineId: "pfizer-vial",
      patient: person(`Person ${index}`, lastEmail),
      now,
      ids,
    });
    expect(result.ok, result.error).toBe(true);
    state = result.state;
  }
  return { state, lastEmail };
}

describe("vaccine booking", () => {
  it("keeps one open pool and proposes the soonest clinic day when the vial is full", () => {
    const { state } = fillPfizer(5);
    expect(activePool(state, "pfizer-vial")).toHaveLength(5);
    expect(state.groups).toHaveLength(0);

    const full = fillPfizer(6);
    const date = soonestClinicDay(full.state, now);
    expect(date).toBe("2026-09-25");
    expect(full.state.groups).toHaveLength(1);
    expect(full.state.groups[0]?.assignedDate).toBe(date);
    expect(full.state.groups[0]?.entryIds).toHaveLength(6);
    expect(full.state.vaccines.find((vaccine) => vaccine.id === "pfizer-vial")?.usedVials).toBe(1);
    expect(full.state.entries.every((entry) => entry.status === "proposed")).toBe(true);
    expect(full.state.calendar[0]?.description).toContain("Pending");

    const seventh = joinPool(full.state, {
      vaccineId: "pfizer-vial",
      patient: person("Next Person", "next@example.test"),
      now,
      ids: sequentialIds("next"),
    });
    expect(seventh.ok).toBe(true);
    expect(seventh.state.groups).toHaveLength(1);
    expect(activePool(seventh.state, "pfizer-vial").map((entry) => entry.patient.email)).toEqual(["next@example.test"]);
  });

  it("replaces a decline from the pool and sends a changer to the back", () => {
    const full = fillPfizer(6);
    const waiting = joinPool(full.state, {
      vaccineId: "pfizer-vial",
      patient: person("Waiting", "waiting@example.test"),
      now,
      ids: sequentialIds("wait"),
    });
    const proposed = waiting.state.entries.find((entry) => entry.patient.email === "person0@example.test");
    expect(proposed?.token).toBeTruthy();
    const declined = respondToProposal(waiting.state, {
      token: proposed?.token ?? "",
      response: "decline",
      now,
      ids: sequentialIds("decline"),
    });
    expect(declined.ok).toBe(true);
    const replacement = declined.state.entries.find((entry) => entry.patient.email === "waiting@example.test");
    expect(replacement?.status).toBe("proposed");
    expect(declined.state.calendar[0]?.description).toContain("declined");

    const changer = declined.state.entries.find((entry) => entry.patient.email === "person1@example.test" && entry.status === "proposed");
    const changed = respondToProposal(declined.state, {
      token: changer?.token ?? "",
      response: "change",
      now,
      ids: sequentialIds("change"),
    });
    const moved = changed.state.entries.filter((entry) => entry.patient.email === "person1@example.test");
    expect(moved.map((entry) => entry.status).sort()).toEqual(["changed", "in-pool"]);
    expect(moved.find((entry) => entry.status === "in-pool")?.vialGroupId).toBeUndefined();
  });

  it("treats a proposal with no answer for 24 hours as a decline", () => {
    const full = fillPfizer(6);
    const later = new Date(now.getTime() + 25 * 60 * 60 * 1000);
    const expired = expireProposals(full.state, later, sequentialIds("expire"));
    expect(expired.entries.some((entry) => entry.status === "proposed")).toBe(false);
    expect(expired.notices.some((notice) => notice.kind === "timeout")).toBe(true);
  });

  it("gives a direct dose to the first booking and refuses the day when it is full", () => {
    let state = createInitialVaccineState();
    state = {
      ...state,
      vaccines: state.vaccines.map((vaccine) =>
        vaccine.id === "flu-standard" ? { ...vaccine, dosesPerClinicDay: 1 } : vaccine,
      ),
    };
    const ids = sequentialIds("flu");
    const first = bookDirect(state, {
      vaccineId: "flu-standard",
      isoDate: "2026-09-25",
      patient: person("Flu One", "flu1@example.test"),
      now,
      ids,
    });
    expect(first.ok, first.error).toBe(true);
    expect(first.notice?.body).toContain("FLU-");
    expect(first.state.vaccines.find((vaccine) => vaccine.id === "flu-standard")?.usedDoses).toBe(1);
    const second = bookDirect(first.state, {
      vaccineId: "flu-standard",
      isoDate: "2026-09-25",
      patient: person("Flu Two", "flu2@example.test"),
      now,
      ids,
    });
    expect(second.ok).toBe(false);
    expect(second.state.bookings).toHaveLength(1);
  });

  it("waitlists an out-of-stock vaccine and tells the list when stock returns", () => {
    const state = createInitialVaccineState();
    const ids = sequentialIds("stock");
    const joined = joinWaitlist(state, {
      vaccineId: "pfizer-prefilled",
      patient: person("Wait List", "wait@example.test"),
      now,
      ids,
    });
    expect(joined.ok, joined.error).toBe(true);
    const opened = updateVaccine(joined.state, {
      vaccineId: "pfizer-prefilled",
      available: true,
      totalDoses: 4,
      now,
      ids,
    });
    expect(opened.ok).toBe(true);
    expect(opened.state.waitlist[0]?.notifiedAt).toBe(now.toISOString());
    expect(opened.state.notices.some((notice) => notice.kind === "waitlist-open")).toBe(true);

    const booked = bookDirect(opened.state, {
      vaccineId: "pfizer-prefilled",
      isoDate: "2026-09-25",
      patient: person("Wait List", "wait@example.test"),
      now,
      ids,
    });
    expect(booked.ok, booked.error).toBe(true);
    expect(booked.state.waitlist[0]?.status).toBe("booked");
  });

  it("requires consent and does not keep a second copy of the same waitlist email", () => {
    const state = createInitialVaccineState();
    const ids = sequentialIds("rules");
    const refused = joinPool(state, {
      vaccineId: "pfizer-vial",
      patient: { ...person("No Consent", "no@example.test"), consentGiven: false },
      now,
      ids,
    });
    expect(refused.ok).toBe(false);
    const once = joinWaitlist(state, {
      vaccineId: "moderna-prefilled",
      patient: person("Once", "once@example.test"),
      now,
      ids,
    });
    const twice = joinWaitlist(once.state, {
      vaccineId: "moderna-prefilled",
      patient: person("Once", "once@example.test"),
      now,
      ids,
    });
    expect(twice.ok).toBe(false);
  });
});

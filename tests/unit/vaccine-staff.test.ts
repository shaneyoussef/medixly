import { describe, expect, it } from "vitest";
import { demoBoard, isShortVial, timeLabel, toBoard, type BoardVial } from "@/lib/vaccine/board";
import { clinicDaysToIcs } from "@/lib/vaccine/ics";

describe("vaccine calendar feed", () => {
  const ics = clinicDaysToIcs(
    {
      pharmacy: "Old Park Pharmacy",
      days: [
        {
          date: "2026-09-29",
          opens: "2026-09-29T15:00:00Z",
          closes: "2026-09-29T22:00:00Z",
          hours: "11:00 AM – 1:00 PM, 3:00 PM – 6:00 PM",
          people: [
            { name: "Pat Doe", phone: "613 555 0199", vaccine: "Pfizer (Vial)" },
            { name: "Ann, Lee", phone: "613 555 0188", vaccine: "Flu Standard Dose" },
          ],
        },
      ],
    },
    new Date("2026-09-28T13:00:00Z"),
  );

  it("writes one timed event per clinic day with who is coming", () => {
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("UID:vaccine-clinic-2026-09-29@medixly");
    expect(ics).toContain("DTSTART:20260929T150000Z");
    expect(ics).toContain("DTEND:20260929T220000Z");
    expect(ics).toContain("SUMMARY:Vaccine clinic: 2 patients");
    const unfolded = ics.replace(/\r\n /g, "");
    expect(unfolded).toContain("Ann\\, Lee · 613 555 0188 · Flu Standard Dose");
    expect(unfolded).toContain("Pfizer (Vial): 1");
  });

  it("keeps every line within 75 octets", () => {
    for (const line of ics.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
});

describe("vaccine board", () => {
  const vial = (over: Partial<BoardVial>): BoardVial => ({
    id: "v",
    vaccine: "Pfizer (Vial)",
    vialNumber: 1,
    clinicDate: "2026-09-29",
    hours: "",
    capacity: 6,
    status: "ready",
    decision: null,
    confirmed: 3,
    pending: 0,
    people: [],
    ...over,
  });

  it("asks for a decision only on a short vial nobody is still answering", () => {
    expect(isShortVial(vial({}))).toBe(true);
    expect(isShortVial(vial({ confirmed: 6 }))).toBe(false);
    expect(isShortVial(vial({ status: "proposed", pending: 1 }))).toBe(false);
    expect(isShortVial(vial({ decision: "go" }))).toBe(false);
  });

  it("reads times and rows from the database", () => {
    expect(timeLabel("13:05")).toBe("1:05 PM");
    expect(timeLabel("00:30")).toBe("12:30 AM");
    const board = toBoard({ today: "2026-09-28", vials: [{ id: "g", status: "ready", confirmed: 2, capacity: 6, people: [] }] });
    expect(board.vials[0]).toMatchObject({ id: "g", status: "ready", confirmed: 2, decision: null });
    expect(board.email.connected).toBe(false);
  });

  it("shows the demo pharmacy's stock and opening week", () => {
    const demo = demoBoard(new Date("2026-09-28T13:00:00Z"));
    expect(demo.demo).toBe(true);
    expect(demo.vaccines).toHaveLength(6);
    expect(demo.schedule.find((d) => d.weekday === 2)?.sessions).toEqual([
      { starts: "11:00", ends: "13:00" },
      { starts: "15:00", ends: "18:00" },
    ]);
  });
});

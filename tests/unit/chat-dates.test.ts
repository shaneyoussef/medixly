import { describe, expect, it } from "vitest";
import { dayKey, dayLabel } from "@/lib/chat/dates";
import { groupRequestsByDate, type PatientRequest } from "@/lib/requests/history";

const NOW = new Date(2026, 8, 26, 10, 0); // Sat 26 Sep 2026, 10:00 local

describe("day labels", () => {
  it("reads like a phone's messages app", () => {
    expect(dayLabel(new Date(2026, 8, 26, 0, 5), NOW)).toBe("Today");
    expect(dayLabel(new Date(2026, 8, 25, 23, 50), NOW)).toBe("Yesterday");
    expect(dayLabel(new Date(2026, 8, 21, 9), NOW)).toBe(
      new Intl.DateTimeFormat(undefined, { weekday: "long" }).format(new Date(2026, 8, 21)),
    );
    expect(dayLabel(new Date(2026, 8, 12), NOW)).toBe(
      new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(new Date(2026, 8, 12)),
    );
    expect(dayLabel(new Date(2025, 11, 30), NOW)).toContain("2025");
  });

  it("puts two moments on the same calendar day together", () => {
    expect(dayKey(new Date(2026, 8, 26, 0, 1))).toBe(dayKey(new Date(2026, 8, 26, 23, 59)));
    expect(dayKey(new Date(2026, 8, 26))).not.toBe(dayKey(new Date(2026, 8, 25, 23, 59)));
  });
});

describe("request history", () => {
  const request = (id: string, submitted: Date): PatientRequest => ({
    id,
    reference: `MX-${id}`,
    serviceId: "REFILL",
    status: "SUBMITTED",
    submittedAt: submitted.toISOString(),
    updatedAt: submitted.toISOString(),
  });

  it("groups newest first into Today, This week and Earlier, dropping empty groups", () => {
    const groups = groupRequestsByDate(
      [
        request("OLD", new Date(2026, 7, 1)),
        request("TODAY1", new Date(2026, 8, 26, 8)),
        request("WEEK", new Date(2026, 8, 23)),
        request("TODAY2", new Date(2026, 8, 26, 9)),
      ],
      NOW,
    );
    expect(groups.map((group) => [group.label, group.requests.map((r) => r.id)])).toEqual([
      ["Today", ["TODAY2", "TODAY1"]],
      ["This week", ["WEEK"]],
      ["Earlier", ["OLD"]],
    ]);
    expect(groupRequestsByDate([request("WEEK", new Date(2026, 8, 23))], NOW).map((g) => g.label)).toEqual([
      "This week",
    ]);
  });
});

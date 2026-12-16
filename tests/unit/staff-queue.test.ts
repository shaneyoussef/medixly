import { describe, expect, it } from "vitest";
import { isQueueFilter, queueFilters } from "@/lib/staff/filters";

describe("what the queue offers to filter by", () => {
  it("drops assignment filters for a single pharmacist", () => {
    const ids = queueFilters(true).map((filter) => filter.id);
    expect(ids).toEqual(["open", "new", "in_progress", "waiting_on_patient", "all"]);
  });

  it("offers assignment filters once there is a team", () => {
    const ids = queueFilters(false).map((filter) => filter.id);
    expect(ids).toEqual(["open", "unassigned", "mine", "waiting_on_patient", "all"]);
  });

  it("still recognises every filter, so an old bookmark keeps working", () => {
    for (const id of ["open", "new", "in_progress", "unassigned", "mine", "waiting_on_patient", "all"]) {
      expect(isQueueFilter(id)).toBe(true);
    }
    expect(isQueueFilter("everything")).toBe(false);
    expect(isQueueFilter(undefined)).toBe(false);
  });
});

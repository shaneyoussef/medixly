import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  REQUEST_STATUSES,
  canTransition,
  isOpen,
  isOverdue,
  isTerminal,
  isWaitingOnPharmacy,
  transitionRequiresNote,
  transitionsFor,
  type Actor,
  type RequestStatus,
} from "@/lib/requests/status";

describe("what staff may do", () => {
  it("picks a new request up, asks for more, or says it cannot be done", () => {
    expect(transitionsFor("SUBMITTED", "staff").map((t) => t.to).sort()).toEqual([
      "IN_PROGRESS",
      "NEEDS_INFO",
      "REJECTED",
    ]);
  });

  it("cannot jump a new request straight to completed", () => {
    expect(canTransition("SUBMITTED", "COMPLETED", "staff")).toBe(false);
    expect(canTransition("READY", "COMPLETED", "staff")).toBe(true);
  });

  it("cannot cancel on the patient's behalf", () => {
    expect(canTransition("SUBMITTED", "CANCELLED", "staff")).toBe(false);
  });

  it("must give a reason when the patient is told something", () => {
    expect(transitionRequiresNote("SUBMITTED", "NEEDS_INFO", "staff")).toBe(true);
    expect(transitionRequiresNote("SUBMITTED", "REJECTED", "staff")).toBe(true);
    expect(transitionRequiresNote("SUBMITTED", "IN_PROGRESS", "staff")).toBe(false);
  });
});

describe("what a patient may do", () => {
  it("cancels before the pharmacy starts, and answers a question", () => {
    expect(canTransition("SUBMITTED", "CANCELLED", "patient")).toBe(true);
    expect(canTransition("NEEDS_INFO", "SUBMITTED", "patient")).toBe(true);
  });

  it("cannot cancel once the pharmacy is working on it", () => {
    expect(canTransition("IN_PROGRESS", "CANCELLED", "patient")).toBe(false);
    expect(canTransition("READY", "CANCELLED", "patient")).toBe(false);
  });

  it("cannot mark their own request done", () => {
    expect(canTransition("READY", "COMPLETED", "patient")).toBe(false);
  });
});

describe("finished requests", () => {
  it("cannot be reopened by anyone", () => {
    for (const status of ["COMPLETED", "REJECTED", "CANCELLED"] as RequestStatus[]) {
      expect(isTerminal(status)).toBe(true);
      for (const actor of ["patient", "staff"] as Actor[]) {
        expect(transitionsFor(status, actor)).toHaveLength(0);
      }
    }
  });

  it("drop out of the pharmacy's open queue", () => {
    expect(isOpen("COMPLETED")).toBe(false);
    expect(isOpen("SUBMITTED")).toBe(true);
    expect(isOpen("NEEDS_INFO")).toBe(true);
  });
});

describe("being late", () => {
  const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();

  it("counts only time the pharmacy is holding the request", () => {
    expect(isOverdue({ status: "SUBMITTED", submittedAt: hoursAgo(9) })).toBe(true);
    expect(isOverdue({ status: "SUBMITTED", submittedAt: hoursAgo(1) })).toBe(false);
  });

  it("never blames the pharmacy while it waits on the patient", () => {
    expect(isOverdue({ status: "NEEDS_INFO", submittedAt: hoursAgo(200) })).toBe(false);
    expect(isWaitingOnPharmacy("NEEDS_INFO")).toBe(false);
  });

  it("never marks a finished request late", () => {
    expect(isOverdue({ status: "COMPLETED", submittedAt: hoursAgo(200) })).toBe(false);
    expect(isOverdue({ status: "CANCELLED", submittedAt: hoursAgo(200) })).toBe(false);
  });
});

/**
 * The dashboard's buttons come from the table in status.ts and the database
 * enforces its own copy in SQL. If the two ever disagree, a pharmacist sees a
 * button the server refuses, or the server allows something nobody reviewed.
 */
describe("the screen and the database agree", () => {
  const sql = readFileSync("supabase/migrations/0002_service_requests.sql", "utf8");

  function sqlAllows(actor: Actor, from: RequestStatus): string[] {
    const branch = sql.split(`when v_kind = '${actor}' then case v_request.status`)[1];
    const line = branch.split("\n").find((l) => l.includes(`when '${from}'`));
    if (!line) return [];
    const inList = line.match(/in \(([^)]*)\)/);
    if (inList) return inList[1].split(",").map((s) => s.trim().replace(/'/g, ""));
    const single = line.match(/=\s*'([A-Z_]+)'/);
    return single ? [single[1]] : [];
  }

  for (const actor of ["staff", "patient"] as Actor[]) {
    for (const from of REQUEST_STATUSES) {
      it(`${actor} transitions out of ${from} match`, () => {
        const inCode = transitionsFor(from, actor).map((t) => t.to).sort();
        expect(sqlAllows(actor, from).sort()).toEqual(inCode);
      });
    }
  }
});

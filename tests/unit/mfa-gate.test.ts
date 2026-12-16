import { describe, expect, it } from "vitest";
import { mfaGate, mfaRedirectPath } from "@/lib/staff/mfaGate";

describe("who gets into the dashboard", () => {
  it("sends a staff member with no second factor to set one up", () => {
    expect(mfaGate({ hasVerifiedFactor: false, currentLevel: "aal1", isDemo: false })).toBe("enrol");
  });

  it("asks for a code from someone who has a factor but has not used it", () => {
    expect(mfaGate({ hasVerifiedFactor: true, currentLevel: "aal1", isDemo: false })).toBe(
      "challenge",
    );
  });

  it("lets in a staff member who has completed both steps", () => {
    expect(mfaGate({ hasVerifiedFactor: true, currentLevel: "aal2", isDemo: false })).toBe("allow");
  });

  it("never treats a missing assurance level as good enough", () => {
    expect(mfaGate({ hasVerifiedFactor: true, currentLevel: null, isDemo: false })).toBe(
      "challenge",
    );
  });

  it("treats an unrecognised assurance level as not good enough", () => {
    expect(mfaGate({ hasVerifiedFactor: true, currentLevel: "aal3", isDemo: false })).toBe(
      "challenge",
    );
  });

  it("does not block the labelled demo, which has no account service at all", () => {
    expect(mfaGate({ hasVerifiedFactor: false, currentLevel: null, isDemo: true })).toBe("allow");
  });

  it("maps each outcome to exactly one destination", () => {
    expect(mfaRedirectPath("enrol")).toBe("/staff/security");
    expect(mfaRedirectPath("challenge")).toBe("/staff/verify");
    expect(mfaRedirectPath("allow")).toBeNull();
  });
});

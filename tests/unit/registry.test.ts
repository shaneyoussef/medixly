import { describe, expect, it } from "vitest";
import {
  SERVICES,
  SERVICE_IDS,
  SERVICE_MENU_ORDER,
  isServiceId,
} from "@/lib/services/registry";

describe("service registry", () => {
  it("exposes the eleven launch services with stable identifiers", () => {
    expect([...SERVICE_IDS].sort()).toEqual(
      [
        "ASK_PHARMACIST",
        "COPAY",
        "MEDICATION_PICKUP",
        "MINOR_AILMENT",
        "NEW_MEDICATION",
        "NEW_PRESCRIPTION",
        "REFILL",
        "SHOP",
        "TRANSFER",
        "VACCINE",
        "VIDEO_CALL",
      ].sort(),
    );
  });

  it("shows every service in the menu exactly once", () => {
    expect([...SERVICE_MENU_ORDER].sort()).toEqual([...SERVICE_IDS].sort());
    expect(new Set(SERVICE_MENU_ORDER).size).toBe(SERVICE_MENU_ORDER.length);
  });

  it("keys every definition by its own id", () => {
    for (const id of SERVICE_IDS) {
      expect(SERVICES[id].id).toBe(id);
    }
  });

  it("rejects unknown service identifiers", () => {
    expect(isServiceId("REFILL")).toBe(true);
    expect(isServiceId("REFILLS")).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { deliveryProfileColumns } from "@/lib/profile/deliveryFields";

describe("delivery profile columns", () => {
  it("stores a blank field as null", () => {
    expect(
      deliveryProfileColumns({ phone: "   ", address: "10 Main Street", notes: "" }),
    ).toEqual({
      delivery_phone: null,
      delivery_address: "10 Main Street",
      delivery_notes: null,
    });
  });

  it("keeps a phone, address, and note within the profile limits", () => {
    expect(
      deliveryProfileColumns({
        phone: "  613 555 0199  ",
        address: "  10 Main Street  ",
        notes: "  Buzzer 4  ",
      }),
    ).toEqual({
      delivery_phone: "613 555 0199",
      delivery_address: "10 Main Street",
      delivery_notes: "Buzzer 4",
    });
  });
});

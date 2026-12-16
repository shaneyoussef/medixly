import { describe, expect, it } from "vitest";
import {
  canSend,
  chatReducer,
  initialChatState,
  type ChatState,
  type ServiceCardEntry,
} from "@/lib/chat/state";

function reduce(state: ChatState, ...actions: Parameters<typeof chatReducer>[1][]): ChatState {
  return actions.reduce(chatReducer, state);
}

describe("chat reducer", () => {
  it("sends a plain text message when no service is selected", () => {
    const state = reduce(
      initialChatState,
      { type: "SET_DRAFT_TEXT", text: "  hello  " },
      { type: "SEND", id: "m1", at: 1000 },
    );

    expect(state.entries).toHaveLength(1);
    expect(state.entries[0]).toMatchObject({ kind: "patient_message", text: "hello", delivery: "sending" });
    expect(state.draftText).toBe("");
  });

  it("opens the service card on Send instead of submitting it", () => {
    const state = reduce(
      initialChatState,
      { type: "SELECT_SERVICE", serviceId: "REFILL" },
      { type: "SEND", id: "c1", at: 1000 },
    );

    const card = state.entries[0] as ServiceCardEntry;
    expect(card.kind).toBe("service_card");
    expect(card.status).toBe("open");
    expect(card.requestId).toBeNull();
    // The chip is consumed so the next Send is an ordinary message.
    expect(state.selectedService).toBeNull();
    // No patient message was produced, so nothing was transmitted.
    expect(state.entries.filter((e) => e.kind === "patient_message")).toHaveLength(0);
  });

  it("carries typed text into the card as a note rather than sending it", () => {
    const state = reduce(
      initialChatState,
      { type: "SELECT_SERVICE", serviceId: "REFILL" },
      { type: "SET_DRAFT_TEXT", text: "two medications please" },
      { type: "SEND", id: "c1", at: 1000 },
    );

    expect((state.entries[0] as ServiceCardEntry).openingNote).toBe("two medications please");
    expect(state.draftText).toBe("");
  });

  it("treats a repeated Send with the same id as one entry", () => {
    const state = reduce(
      initialChatState,
      { type: "SET_DRAFT_TEXT", text: "hello" },
      { type: "SEND", id: "m1", at: 1000 },
      { type: "SEND", id: "m1", at: 1001 },
    );

    expect(state.entries).toHaveLength(1);
  });

  it("ignores Send with an empty draft and no service", () => {
    const state = reduce(initialChatState, { type: "SET_DRAFT_TEXT", text: "   " }, {
      type: "SEND",
      id: "m1",
      at: 1000,
    });

    expect(state.entries).toHaveLength(0);
  });

  it("allows Send with a service selected and no text", () => {
    const withService = chatReducer(initialChatState, { type: "SELECT_SERVICE", serviceId: "VACCINE" });
    expect(canSend(withService)).toBe(true);
    expect(canSend(initialChatState)).toBe(false);
  });

  it("marks a message as failed while offline", () => {
    const state = reduce(
      initialChatState,
      { type: "SET_ONLINE", online: false },
      { type: "SET_DRAFT_TEXT", text: "hello" },
      { type: "SEND", id: "m1", at: 1000 },
    );

    expect(state.entries[0]).toMatchObject({ delivery: "failed" });
  });

  it("discards an open card and leaves nothing behind", () => {
    const state = reduce(
      initialChatState,
      { type: "SELECT_SERVICE", serviceId: "REFILL" },
      { type: "SET_DRAFT_TEXT", text: "sensitive note" },
      { type: "SEND", id: "c1", at: 1000 },
      { type: "DISCARD_CARD", id: "c1" },
    );

    expect(state.entries).toHaveLength(0);
    expect(JSON.stringify(state)).not.toContain("sensitive note");
  });

  it("never discards a submitted card", () => {
    const opened = reduce(
      initialChatState,
      { type: "SELECT_SERVICE", serviceId: "REFILL" },
      { type: "SEND", id: "c1", at: 1000 },
    );
    const submitted: ChatState = {
      ...opened,
      entries: opened.entries.map((entry) =>
        entry.kind === "service_card" ? { ...entry, status: "submitted", requestId: "req_1" } : entry,
      ),
    };

    expect(chatReducer(submitted, { type: "DISCARD_CARD", id: "c1" }).entries).toHaveLength(1);
  });

  it("replaces secure messages and keeps an open service card", () => {
    const opened = reduce(
      initialChatState,
      { type: "SELECT_SERVICE", serviceId: "REFILL" },
      { type: "SEND", id: "c1", at: 1000 },
    );

    const state = chatReducer(opened, {
      type: "HYDRATE_SECURE_MESSAGES",
      messages: [
        {
          kind: "patient_message",
          id: "m1",
          at: 900,
          text: "hello",
          delivery: "sent",
        },
      ],
    });

    expect(state.entries.map((entry) => entry.kind)).toEqual(["patient_message", "service_card"]);
    expect(JSON.stringify(state.entries)).not.toContain("ciphertext");
  });

  it("walks a refill from several prescriptions to a confirmed delivery", () => {
    const opened = reduce(
      initialChatState,
      { type: "SELECT_SERVICE", serviceId: "REFILL" },
      { type: "SEND", id: "c1", at: 1000 },
    );

    const withItems = reduce(
      opened,
      { type: "REFILL_ADD_PRESCRIPTION", id: "c1", prescription: { id: "p1", kind: "name", value: "  Atorvastatin  " } },
      { type: "REFILL_ADD_PRESCRIPTION", id: "c1", prescription: { id: "p2", kind: "number", value: "RX100" } },
      { type: "REFILL_ADD_PRESCRIPTION", id: "c1", prescription: { id: "p2", kind: "number", value: "RX100" } },
      { type: "REFILL_SEND_PRESCRIPTIONS", id: "c1" },
    );

    const card = () => withItems.entries[0] as ServiceCardEntry;
    expect(card().refill?.prescriptions.map((item) => item.value)).toEqual(["Atorvastatin", "RX100"]);
    expect(card().refill?.step).toBe("fulfillment");

    const delivering = reduce(
      withItems,
      {
        type: "REFILL_CHOOSE_FULFILLMENT",
        id: "c1",
        fulfillment: "delivery",
        saved: { phone: "+16135550100", address: "10 Main Street", notes: "Buzzer 4" },
      },
      {
        type: "REFILL_ADVANCE_FULFILLMENT",
        id: "c1",
        saved: { phone: "+16135550100", address: "10 Main Street", notes: "Buzzer 4" },
      },
    );
    expect((delivering.entries[0] as ServiceCardEntry).refill).toMatchObject({
      step: "delivery",
      delivery: { phone: "+16135550100", address: "10 Main Street", notes: "Buzzer 4" },
    });

    const typed = chatReducer(delivering, {
      type: "REFILL_UPDATE_DELIVERY",
      id: "c1",
      phone: "613 555 0100",
      address: "10 Main Street",
      notes: "Buzzer 4",
    });
    const confirmed = chatReducer(typed, { type: "REFILL_CONFIRM_DELIVERY", id: "c1" });
    expect((confirmed.entries[0] as ServiceCardEntry).refill).toMatchObject({
      step: "confirmed",
      deliveryConfirmed: true,
      delivery: { phone: "613 555 0100", address: "10 Main Street", notes: "Buzzer 4" },
    });

    const editing = chatReducer(confirmed, { type: "REFILL_EDIT_DELIVERY", id: "c1" });
    expect((editing.entries[0] as ServiceCardEntry).refill?.step).toBe("delivery");
    expect((editing.entries[0] as ServiceCardEntry).status).toBe("open");
    expect((editing.entries[0] as ServiceCardEntry).requestId).toBeNull();
  });

  it("shows the pickup message choice without creating a pharmacy request", () => {
    const state = reduce(
      initialChatState,
      { type: "SELECT_SERVICE", serviceId: "REFILL" },
      { type: "SEND", id: "c1", at: 1000 },
      { type: "REFILL_ADD_PRESCRIPTION", id: "c1", prescription: { id: "p1", kind: "name", value: "Ventolin" } },
      { type: "REFILL_SEND_PRESCRIPTIONS", id: "c1" },
      {
        type: "REFILL_CHOOSE_FULFILLMENT",
        id: "c1",
        fulfillment: "pickup",
        saved: { phone: "", address: "", notes: "" },
      },
      { type: "REFILL_ADVANCE_FULFILLMENT", id: "c1", saved: { phone: "", address: "", notes: "" } },
    );

    const card = state.entries[0] as ServiceCardEntry;
    expect(card.refill?.fulfillment).toBe("pickup");
    expect(card.refill?.step).toBe("confirmed");
    expect(card.status).toBe("open");
    expect(card.requestId).toBeNull();
  });

  it("refuses to confirm delivery details that are missing a phone or address", () => {
    const state = reduce(
      initialChatState,
      { type: "SELECT_SERVICE", serviceId: "REFILL" },
      { type: "SEND", id: "c1", at: 1000 },
      { type: "REFILL_ADD_PRESCRIPTION", id: "c1", prescription: { id: "p1", kind: "name", value: "Ventolin" } },
      { type: "REFILL_SEND_PRESCRIPTIONS", id: "c1" },
      {
        type: "REFILL_CHOOSE_FULFILLMENT",
        id: "c1",
        fulfillment: "delivery",
        saved: { phone: "", address: "", notes: "" },
      },
      { type: "REFILL_ADVANCE_FULFILLMENT", id: "c1", saved: { phone: "", address: "", notes: "" } },
      { type: "REFILL_CONFIRM_DELIVERY", id: "c1" },
    );

    expect((state.entries[0] as ServiceCardEntry).refill?.step).toBe("delivery");
  });

  it("fills only blank delivery fields and keeps what the patient already typed", () => {
    const opened = reduce(
      initialChatState,
      { type: "SELECT_SERVICE", serviceId: "REFILL" },
      { type: "SEND", id: "c1", at: 1000 },
      { type: "REFILL_ADD_PRESCRIPTION", id: "c1", prescription: { id: "p1", kind: "name", value: "Ventolin" } },
      { type: "REFILL_SEND_PRESCRIPTIONS", id: "c1" },
      {
        type: "REFILL_CHOOSE_FULFILLMENT",
        id: "c1",
        fulfillment: "delivery",
        saved: { phone: "613 555 0199", address: "10 Main Street", notes: "Buzzer 4" },
      },
      {
        type: "REFILL_ADVANCE_FULFILLMENT",
        id: "c1",
        saved: { phone: "613 555 0199", address: "10 Main Street", notes: "Buzzer 4" },
      },
      {
        type: "REFILL_UPDATE_DELIVERY",
        id: "c1",
        phone: "613 555 0101",
        address: "22 Oak Avenue",
        notes: "",
      },
      {
        type: "REFILL_CHOOSE_FULFILLMENT",
        id: "c1",
        fulfillment: "pickup",
        saved: { phone: "613 555 0199", address: "10 Main Street", notes: "Buzzer 4" },
      },
      {
        type: "REFILL_CHOOSE_FULFILLMENT",
        id: "c1",
        fulfillment: "delivery",
        saved: { phone: "999", address: "Should not replace", notes: "Gate code" },
      },
    );

    expect((opened.entries[0] as ServiceCardEntry).refill?.delivery).toEqual({
      phone: "613 555 0101",
      address: "22 Oak Avenue",
      notes: "Gate code",
    });
  });

  it("keeps one transfer source active, then a pharmacy name, then delivery details", () => {
    const opened = reduce(
      initialChatState,
      { type: "SELECT_SERVICE", serviceId: "TRANSFER" },
      { type: "SEND", id: "c1", at: 1 },
      { type: "TRANSFER_CHOOSE_SOURCE", id: "c1", source: "number" },
      { type: "TRANSFER_ADD_ITEM", id: "c1", itemId: "i1", value: "RX100" },
      { type: "TRANSFER_CHOOSE_SOURCE", id: "c1", source: "name" },
    );
    expect((opened.entries[0] as ServiceCardEntry).transfer?.items).toEqual([]);

    const named = reduce(
      opened,
      { type: "TRANSFER_ADD_ITEM", id: "c1", itemId: "i2", value: "Atorvastatin" },
      { type: "TRANSFER_SEND_SOURCE", id: "c1" },
      { type: "TRANSFER_CHOOSE_PHARMACY_MODE", id: "c1", mode: "details" },
      {
        type: "TRANSFER_UPDATE_PHARMACY",
        id: "c1",
        name: "Riverside",
        phone: "613 555 0100",
        address: "4 River Road",
      },
      { type: "TRANSFER_CHOOSE_PHARMACY_MODE", id: "c1", mode: "search" },
    );
    expect((named.entries[0] as ServiceCardEntry).transfer?.pharmacy).toEqual({
      name: "Riverside",
      phone: "",
      address: "",
    });

    const delivering = reduce(
      named,
      { type: "TRANSFER_SEND_PHARMACY", id: "c1" },
      {
        type: "TRANSFER_CHOOSE_FULFILLMENT",
        id: "c1",
        fulfillment: "delivery",
        saved: { phone: "613 555 0199", address: "10 Main Street", notes: "" },
      },
      {
        type: "TRANSFER_ADVANCE_FULFILLMENT",
        id: "c1",
        saved: { phone: "613 555 0199", address: "10 Main Street", notes: "" },
      },
    );
    const card = delivering.entries[0] as ServiceCardEntry;
    expect(card.transfer).toMatchObject({
      step: "delivery",
      source: "name",
      pharmacy: { name: "Riverside", phone: "", address: "" },
      delivery: { phone: "613 555 0199", address: "10 Main Street" },
    });
    expect(card.status).toBe("open");
    expect(card.requestId).toBeNull();
  });

  it("sends a full-profile transfer without a medication list", () => {
    const state = reduce(
      initialChatState,
      { type: "SELECT_SERVICE", serviceId: "TRANSFER" },
      { type: "SEND", id: "c1", at: 1 },
      { type: "TRANSFER_CHOOSE_SOURCE", id: "c1", source: "profile" },
      { type: "TRANSFER_SEND_SOURCE", id: "c1" },
    );
    expect((state.entries[0] as ServiceCardEntry).transfer?.step).toBe("pharmacy");
    expect((state.entries[0] as ServiceCardEntry).transfer?.items).toEqual([]);
  });

  it("keeps one prescription choice, then one photo, then delivery details", () => {
    const chosen = reduce(
      initialChatState,
      { type: "SELECT_SERVICE", serviceId: "NEW_PRESCRIPTION" },
      { type: "SEND", id: "c1", at: 1 },
      { type: "PRESCRIPTION_CHOOSE_KIND", id: "c1", kind: "renewal" },
      { type: "PRESCRIPTION_CHOOSE_KIND", id: "c1", kind: "new" },
      { type: "PRESCRIPTION_SEND_KIND", id: "c1" },
      { type: "PRESCRIPTION_CHOOSE_PHOTO_MODE", id: "c1", mode: "upload" },
      { type: "PRESCRIPTION_ATTACH_PHOTO", id: "c1", name: "script.pdf" },
      { type: "PRESCRIPTION_CHOOSE_PHOTO_MODE", id: "c1", mode: "camera" },
    );
    expect((chosen.entries[0] as ServiceCardEntry).prescription).toMatchObject({
      kind: "new",
      photoMode: "camera",
      photo: null,
    });

    const delivering = reduce(
      chosen,
      { type: "PRESCRIPTION_ATTACH_PHOTO", id: "c1", name: "script.jpg" },
      { type: "PRESCRIPTION_SEND_PHOTO", id: "c1" },
      {
        type: "PRESCRIPTION_CHOOSE_FULFILLMENT",
        id: "c1",
        fulfillment: "delivery",
        saved: { phone: "613 555 0199", address: "10 Main Street", notes: "" },
      },
      {
        type: "PRESCRIPTION_ADVANCE_FULFILLMENT",
        id: "c1",
        saved: { phone: "613 555 0199", address: "10 Main Street", notes: "" },
      },
    );
    const card = delivering.entries[0] as ServiceCardEntry;
    expect(card.prescription).toMatchObject({
      step: "delivery",
      photo: { name: "script.jpg" },
      delivery: { phone: "613 555 0199", address: "10 Main Street" },
    });
    expect(card.status).toBe("open");
    expect(card.requestId).toBeNull();
    expect(JSON.stringify(card)).not.toContain("data:");
  });

  it("discards refill answers along with the card", () => {
    const state = reduce(
      initialChatState,
      { type: "SELECT_SERVICE", serviceId: "REFILL" },
      { type: "SEND", id: "c1", at: 1000 },
      { type: "REFILL_ADD_PRESCRIPTION", id: "c1", prescription: { id: "p1", kind: "name", value: "Secret med" } },
      { type: "DISCARD_CARD", id: "c1" },
    );

    expect(state.entries).toHaveLength(0);
    expect(JSON.stringify(state)).not.toContain("Secret med");
  });

  it("does not duplicate a repeated realtime pharmacy message", () => {
    const state = reduce(
      initialChatState,
      { type: "RECEIVE_PHARMACY_MESSAGE", id: "p1", at: 1, text: "Hi", authorName: "Sara Demo" },
      { type: "RECEIVE_PHARMACY_MESSAGE", id: "p1", at: 1, text: "Hi", authorName: "Sara Demo" },
    );

    expect(state.entries).toHaveLength(1);
  });
});

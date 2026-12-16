import { describe, expect, it } from "vitest";
import { chatReducer, initialChatState, readyToSubmit, type ServiceCardEntry } from "@/lib/chat/state";
import { buildRequestDetails, parseRequestDetails } from "@/lib/requests/details";

function openCard(serviceId: "REFILL" | "MINOR_AILMENT", note = "") {
  let state = chatReducer(initialChatState, { type: "SELECT_SERVICE", serviceId });
  state = chatReducer(state, { type: "SET_DRAFT_TEXT", text: note });
  state = chatReducer(state, { type: "SEND", id: "card-1", at: 1 });
  return state;
}

function card(state: ReturnType<typeof openCard>): ServiceCardEntry {
  const entry = state.entries[0];
  if (entry.kind !== "service_card") throw new Error("no card");
  return entry;
}

const saved = { phone: "", address: "", notes: "" };

describe("request details", () => {
  it("is ready to submit only once the refill's last step is done", () => {
    let state = openCard("REFILL", "Out of pills tomorrow");
    state = chatReducer(state, {
      type: "REFILL_ADD_PRESCRIPTION",
      id: "card-1",
      prescription: { id: "p1", kind: "name", value: "Metformin 500 mg" },
    });
    expect(readyToSubmit(card(state))).toBe(false);
    state = chatReducer(state, { type: "REFILL_SEND_PRESCRIPTIONS", id: "card-1" });
    state = chatReducer(state, { type: "REFILL_CHOOSE_FULFILLMENT", id: "card-1", fulfillment: "pickup", saved });
    state = chatReducer(state, { type: "REFILL_ADVANCE_FULFILLMENT", id: "card-1", saved });
    expect(readyToSubmit(card(state))).toBe(true);

    const details = buildRequestDetails(card(state));
    expect(details.title).toBe("Refill prescription");
    expect(details.sections.map((section) => section.title)).toEqual([
      "Patient's note",
      "Medications",
      "Pickup or delivery",
    ]);
    expect(details.sections[1].rows).toEqual([{ label: "Medication", value: "Metformin 500 mg" }]);
    expect(parseRequestDetails(JSON.stringify(details))).toEqual(details);
  });

  it("freezes a card while it is sending and after it is sent", () => {
    let state = openCard("MINOR_AILMENT");
    state = chatReducer(state, { type: "MINOR_AILMENT_CHOOSE", id: "card-1", conditionId: "uti" });
    state = chatReducer(state, { type: "MINOR_AILMENT_SUBMIT", id: "card-1" });
    state = chatReducer(state, { type: "REQUEST_SENDING", id: "card-1" });
    expect(chatReducer(state, { type: "DISCARD_CARD", id: "card-1" })).toBe(state);

    state = chatReducer(state, { type: "REQUEST_SENT", id: "card-1", requestId: "r1", reference: "MX-ABCDE" });
    expect(card(state)).toMatchObject({ status: "submitted", requestId: "r1" });
    expect(chatReducer(state, { type: "MINOR_AILMENT_CHOOSE", id: "card-1", conditionId: "acne" })).toBe(state);
    // A late failure never un-sends a request the pharmacy already has.
    expect(chatReducer(state, { type: "REQUEST_FAILED", id: "card-1", reason: "error" })).toBe(state);
  });

  it("lets a failed card be retried", () => {
    let state = openCard("MINOR_AILMENT");
    state = chatReducer(state, { type: "REQUEST_FAILED", id: "card-1", reason: "error" });
    state = chatReducer(state, { type: "REQUEST_RETRY", id: "card-1" });
    expect(card(state).submission).toEqual({ state: "idle" });
  });

  it("treats opened details as untrusted input", () => {
    expect(parseRequestDetails("not json")).toBeNull();
    expect(parseRequestDetails(JSON.stringify({ v: 2, service: "REFILL", sections: [] }))).toBeNull();
    expect(parseRequestDetails(JSON.stringify({ v: 1, service: "NOPE", sections: [] }))).toBeNull();
    const cleaned = parseRequestDetails(
      JSON.stringify({ v: 1, service: "REFILL", sections: [{ title: "A", rows: [{ label: "x", value: 5 }] }] }),
    );
    expect(cleaned?.sections[0].rows).toEqual([]);
  });

  it("keeps whole screening questions for the pharmacist", () => {
    const label = `Do you have any of these? ${"A long listed symptom; ".repeat(12)}`;
    const parsed = parseRequestDetails(
      JSON.stringify({ v: 1, service: "MINOR_AILMENT", sections: [{ title: "Safety questions", rows: [{ label, value: "No" }] }] }),
    );
    expect(parsed?.sections[0].rows[0].label).toBe(label);
  });
});

describe("sealed request round trip", () => {
  it("opens on the pharmacy's device exactly as the patient's browser sealed it, and only there", async () => {
    const { generateDeviceKeyPair, openMessage, sealMessage } = await import("@/lib/crypto/e2e");
    const { requestSealContext } = await import("@/lib/requests/submit");
    const patient = await generateDeviceKeyPair();
    const pharmacy = await generateDeviceKeyPair();
    const stranger = await generateDeviceKeyPair();

    let state = openCard("MINOR_AILMENT", "Burning for two days");
    state = chatReducer(state, { type: "MINOR_AILMENT_CHOOSE", id: "card-1", conditionId: "uti" });
    state = chatReducer(state, { type: "MINOR_AILMENT_SUBMIT", id: "card-1" });
    const details = buildRequestDetails(card(state));

    const envelope = await sealMessage({
      plaintext: JSON.stringify(details),
      senderPrivateKey: patient.privateKey,
      senderPublicKeySpki: patient.publicKeySpki,
      recipientPublicKey: pharmacy.publicKey,
      ...requestSealContext("card-1", "patient-1"),
    });
    expect(envelope).not.toContain("Burning");
    expect(envelope).not.toContain("Urinary");

    const open = (privateKey: CryptoKey, idempotencyKey = "card-1") =>
      openMessage({
        envelope,
        privateKey,
        peerPublicKeySpki: patient.publicKeySpki,
        senderPublicKeySpki: patient.publicKeySpki,
        ...requestSealContext(idempotencyKey, "patient-1"),
      });

    expect(parseRequestDetails(await open(pharmacy.privateKey))).toEqual(details);
    await expect(open(stranger.privateKey)).rejects.toThrow();
    // Bound to its own request: the same envelope cannot be replayed as another one.
    await expect(open(pharmacy.privateKey, "card-2")).rejects.toThrow();
  });
});

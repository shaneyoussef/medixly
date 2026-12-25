import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// The live app (Supabase configured), with the network calls replaced.
vi.mock("@/lib/supabase/config", () => ({
  isSupabaseConfigured: () => true,
  readSupabaseConfig: () => ({ url: "https://example.supabase.co", publishableKey: "sb_publishable_test" }),
}));
vi.mock("@/lib/supabase/client", () => ({ createSupabaseBrowserClient: () => null }));
const submitted: string[] = [];
vi.mock("@/lib/requests/submit", () => ({
  submitSealedRequest: async (input: { serviceId: string }) => {
    submitted.push(input.serviceId);
    return { ok: true, requestId: "r1", reference: "MX-TEST1" };
  },
  requestSealContext: () => ({}),
}));
// One stable object: a new messages array on every render would re-render forever.
const thread = vi.hoisted(() => ({ status: "ready", messages: [] as never[], send: vi.fn(async () => undefined), retry: () => undefined }));
vi.mock("@/components/chat/useEncryptedThread", () => ({ useEncryptedThread: () => thread }));
vi.mock("@/lib/video/usePatientVideo", () => ({
  patientVideo: { request: vi.fn(async () => undefined) },
  usePatientVideo: () => ({ call: null, loaded: true, joined: false, error: null }),
  resetPatientVideo: () => undefined,
}));

import { ChatShell } from "@/components/chat/ChatShell";
import { savePendingSend, takePendingSend, takeWebsiteMessage } from "@/lib/chat/pendingSend";
import { chatReducer, initialChatState, type ServiceCardEntry } from "@/lib/chat/state";

const assign = vi.fn();

beforeEach(() => {
  window.sessionStorage.clear();
  submitted.length = 0;
  thread.send.mockClear();
  assign.mockReset();
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { ...window.location, assign, href: "http://localhost/", pathname: "/", search: "", hash: "" },
  });
});
afterEach(cleanup);

/** What public/landing/app.js leaves behind when a visitor presses Send. */
function fromWebsite(text: string) {
  window.sessionStorage.setItem("medixly.websiteMessage", JSON.stringify({ at: Date.now(), text }));
}

async function finishUti(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByTestId("open-service-menu"));
  await user.click(await screen.findByTestId("service-option-MINOR_AILMENT"));
  await user.selectOptions(screen.getByTestId("minor-ailment-condition"), "uti");
  await user.click(screen.getByTestId("minor-ailment-submit"));
  for (const [card, questions] of [
    ["uti-red-flags", ["uti-red-flags"]],
    ["uti-health", ["uti-conditions"]],
    ["uti-more", ["uti-male-at-birth", "uti-first-ever", "uti-last-month", "uti-recurrent", "uti-medicine", "uti-newborn"]],
  ] as const) {
    for (const q of questions) await user.click(await screen.findByTestId(`answer-${q}-no`));
    await user.click(screen.getByTestId(`screening-next-${card}`));
  }
  await user.type(await screen.findByTestId("about-dob"), "1990-04-10");
  await user.selectOptions(screen.getByTestId("about-gender"), "female");
  await user.click(screen.getByTestId("about-pregnant-no"));
  await user.click(screen.getByTestId("about-planning-no"));
  await user.click(screen.getByTestId("about-breastfeeding-no"));
  await user.click(screen.getByTestId("minor-ailment-send"));
}

describe("sign in at the end", () => {
  it("lets a signed-out patient fill the card, then goes to the sign-in page at Send, keeping the card", async () => {
    const user = userEvent.setup();
    render(<ChatShell />);
    await finishUti(user);
    await waitFor(() => expect(assign).toHaveBeenCalledWith(`/sign-in?next=${encodeURIComponent("/chat?resume=1")}`));
    expect(submitted).toEqual([]);
    const pending = takePendingSend();
    expect(pending?.kind).toBe("card");
    expect(pending && pending.kind === "card" ? pending.entry.minorAilment?.conditionId : null).toBe("uti");
  });

  it("sends the card by itself after the patient signs in and comes back", async () => {
    // The card exactly as it was when the patient tapped Send.
    let state = chatReducer(chatReducer(initialChatState, { type: "SELECT_SERVICE", serviceId: "REFILL" }), { type: "SEND", id: "card-1", at: 1 });
    state = chatReducer(state, { type: "REFILL_ADD_PRESCRIPTION", id: "card-1", prescription: { id: "p1", kind: "name", value: "Metformin 500 mg" } });
    state = chatReducer(state, { type: "REFILL_SEND_PRESCRIPTIONS", id: "card-1" });
    const saved = { phone: "", address: "", notes: "" };
    state = chatReducer(state, { type: "REFILL_CHOOSE_FULFILLMENT", id: "card-1", fulfillment: "pickup", saved });
    state = chatReducer(state, { type: "REFILL_ADVANCE_FULFILLMENT", id: "card-1", saved });
    savePendingSend({ kind: "card", entry: state.entries[0] as ServiceCardEntry });

    render(<ChatShell userId="patient-1" viewer={{ isGuest: false, displayName: "Pat" }} />);
    expect(await screen.findByText("Signed in. Sending your request.")).toBeInTheDocument();
    await waitFor(() => expect(submitted).toEqual(["REFILL"]));
    expect(assign).not.toHaveBeenCalled();
    expect(takePendingSend()).toBeNull();
  });

  it("sends a typed message only after signing in", async () => {
    const user = userEvent.setup();
    render(<ChatShell />);
    await user.type(screen.getByTestId("composer-input"), "Do you have my refill?");
    await user.click(screen.getByTestId("composer-send"));
    await waitFor(() => expect(assign).toHaveBeenCalled());
    expect(takePendingSend()).toEqual({ kind: "message", text: "Do you have my refill?" });
  });

  it("takes a message typed on the website through sign-in, reading it once", async () => {
    fromWebsite("Can I take this with food?");
    render(<ChatShell />);
    await waitFor(() => expect(assign).toHaveBeenCalledWith(`/sign-in?next=${encodeURIComponent("/chat?resume=1")}`));
    expect(takePendingSend()).toEqual({ kind: "message", text: "Can I take this with food?" });
    expect(takeWebsiteMessage()).toBeNull();
    expect(thread.send).not.toHaveBeenCalled();
  });

  it("sends a message typed on the website straight away for someone already signed in", async () => {
    fromWebsite("  Can I take this with food?  ");
    render(<ChatShell userId="patient-1" viewer={{ isGuest: false, displayName: "Pat" }} />);
    await waitFor(() => expect(thread.send).toHaveBeenCalledWith("Can I take this with food?", expect.any(String)));
    expect(thread.send).toHaveBeenCalledTimes(1);
    expect(assign).not.toHaveBeenCalled();
  });

  it("drops a website message that is old, empty or damaged", () => {
    fromWebsite("hello");
    expect(takeWebsiteMessage(Date.now() + 6 * 60 * 1000)).toBeNull();
    fromWebsite("   ");
    expect(takeWebsiteMessage()).toBeNull();
    window.sessionStorage.setItem("medixly.websiteMessage", "not json");
    expect(takeWebsiteMessage()).toBeNull();
  });

  it("forgets what was waiting after an hour", () => {
    savePendingSend({ kind: "message", text: "hello" });
    expect(takePendingSend(Date.now() + 61 * 60 * 1000)).toBeNull();
  });
});

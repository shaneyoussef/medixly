import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ChatShell } from "@/components/chat/ChatShell";
import { resetDemoBus } from "@/lib/chat/demoBus";
import { resetMemoryKeyStore } from "@/lib/crypto/keyStore";
import { resetDemoVaccineBook } from "@/lib/vaccine/client";
import { resetDemoVideo } from "@/lib/video/transport";
import { resetPatientVideo } from "@/lib/video/usePatientVideo";

afterEach(cleanup);

beforeEach(() => {
  window.localStorage.clear();
  resetDemoBus();
  resetMemoryKeyStore();
  resetDemoVaccineBook();
  resetDemoVideo();
  resetPatientVideo();
});

async function openRefillCard(user: ReturnType<typeof userEvent.setup>) {
  await openService(user, "REFILL");
}

async function openService(user: ReturnType<typeof userEvent.setup>, serviceId: string) {
  await user.click(screen.getByTestId("open-service-menu"));
  await user.click(await screen.findByTestId(`service-option-${serviceId}`));
}

describe("chat shell", () => {
  it("keeps the conversation in the visible area when the keyboard opens", async () => {
    const listeners = new Map<string, EventListener>();
    const viewport = {
      height: 420,
      width: 390,
      offsetTop: 80,
      offsetLeft: 0,
      addEventListener: (type: string, listener: EventListener) => {
        listeners.set(type, listener);
      },
      removeEventListener: (type: string) => {
        listeners.delete(type);
      },
    };
    const previous = window.visualViewport;
    Object.defineProperty(window, "visualViewport", { configurable: true, value: viewport });

    try {
      render(<ChatShell />);
      const shell = screen.getByTestId("chat-shell");
      await waitFor(() => expect(shell).toHaveStyle({ height: "420px", top: "80px" }));

      viewport.height = 280;
      viewport.offsetTop = 140;
      await act(async () => {
        listeners.get("resize")?.(new Event("resize"));
      });
      await waitFor(() => expect(shell).toHaveStyle({ height: "280px", top: "140px" }));
    } finally {
      Object.defineProperty(window, "visualViewport", { configurable: true, value: previous });
    }
  });

  it("brings a card field into view when the patient types in it", async () => {
    const user = userEvent.setup();
    const original = HTMLElement.prototype.scrollIntoView;
    const scrollIntoView = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoView;

    try {
      render(<ChatShell />);
      await openRefillCard(user);
      scrollIntoView.mockClear();

      const field = screen.getByTestId("refill-value");
      await user.click(field);

      expect(field).toHaveFocus();
      await waitFor(() => expect(scrollIntoView).toHaveBeenCalled());
    } finally {
      HTMLElement.prototype.scrollIntoView = original;
    }
  });

  it("keeps only the newest card as the one to fill", async () => {
    const user = userEvent.setup();
    render(<ChatShell />);
    await openRefillCard(user);

    expect(screen.getByTestId("service-card-REFILL")).toHaveAttribute("data-fill-card", "true");

    await user.type(screen.getByTestId("refill-value"), "Atorvastatin");
    await user.click(screen.getByTestId("refill-add"));
    expect(screen.getByTestId("refill-send")).toHaveTextContent("Next");
    await user.click(screen.getByTestId("refill-send"));

    expect(screen.getByTestId("service-card-REFILL")).not.toHaveAttribute("data-fill-card");
    expect(screen.getByTestId("refill-fulfillment")).toHaveAttribute("data-fill-card", "true");

    await user.click(screen.getByTestId("refill-pickup"));
    expect(screen.getByTestId("refill-advance")).toHaveTextContent("Submit");
    expect(screen.queryByTestId("refill-pickup-message")).not.toBeInTheDocument();
    await user.click(screen.getByTestId("refill-advance"));
    expect(screen.getByTestId("refill-fulfillment")).not.toHaveAttribute("data-fill-card");
    expect(screen.getByTestId("refill-pickup-message")).toHaveAttribute("data-fill-card", "true");
  });

  it("changes Not submitted to Completed, then Submitted", async () => {
    const user = userEvent.setup();
    render(<ChatShell />);
    await openRefillCard(user);

    expect(screen.getByTestId("not-submitted-badge")).toHaveTextContent("Not submitted");

    await user.type(screen.getByTestId("refill-value"), "Atorvastatin");
    await user.click(screen.getByTestId("refill-add"));
    await user.click(screen.getByTestId("refill-send"));

    expect(screen.getByTestId("service-card-REFILL")).toHaveAttribute("data-progress", "completed");
    expect(within(screen.getByTestId("service-card-REFILL")).getByTestId("completed-badge")).toHaveTextContent(
      "Completed",
    );
    expect(screen.getByTestId("refill-fulfillment")).toHaveAttribute("data-progress", "open");

    await user.click(screen.getByTestId("refill-pickup"));
    await user.click(screen.getByTestId("refill-advance"));

    expect(screen.getByTestId("service-card-REFILL")).toHaveAttribute("data-progress", "submitted");
    expect(screen.getByTestId("refill-fulfillment")).toHaveAttribute("data-progress", "submitted");
    expect(screen.getAllByTestId("submitted-badge")).toHaveLength(2);
    expect(screen.queryByTestId("not-submitted-badge")).not.toBeInTheDocument();
  });

  it("marks every service card the patient has to fill", async () => {
    const user = userEvent.setup();
    render(<ChatShell />);

    await openService(user, "SHOP");
    expect(screen.getByTestId("service-card-SHOP")).toHaveAttribute("data-fill-card", "true");

    await openService(user, "MINOR_AILMENT");
    expect(screen.getByTestId("service-card-MINOR_AILMENT")).toHaveAttribute("data-fill-card", "true");

    await openService(user, "VACCINE");
    expect(screen.getByTestId("vaccine-booking")).toHaveAttribute("data-fill-card", "true");

    await openService(user, "VIDEO_CALL");
    expect(screen.getByTestId("video-card")).toHaveAttribute("data-fill-card", "true");
  });

  it("shows the first-use coachmark on a clear home screen", async () => {
    render(<ChatShell />);
    expect(screen.queryByTestId("timeline-empty")).not.toBeInTheDocument();
    expect(screen.queryByTestId("dev-banner")).not.toBeInTheDocument();
    expect(screen.queryByTestId("encryption-status")).not.toBeInTheDocument();
    expect(screen.queryByText("Welcome to Medixly")).not.toBeInTheDocument();
    expect(screen.queryByText("Sara Demo")).not.toBeInTheDocument();
    expect(screen.getByTestId("composer-input")).toBeInTheDocument();
    expect(await screen.findByTestId("coachmark")).toBeInTheDocument();
  });

  it("does not show the coachmark again once dismissed", async () => {
    const user = userEvent.setup();
    render(<ChatShell />);
    await user.click(await screen.findByTestId("coachmark-dismiss"));
    expect(screen.queryByTestId("coachmark")).not.toBeInTheDocument();

    cleanup();
    render(<ChatShell />);
    await waitFor(() => expect(screen.queryByTestId("coachmark")).not.toBeInTheDocument());
  });

  it("shows the voice button until the patient starts writing, then a disabled Send", async () => {
    const user = userEvent.setup();
    render(<ChatShell />);
    expect(screen.getByTestId("composer-voice")).toBeInTheDocument();
    expect(screen.queryByTestId("composer-send")).not.toBeInTheDocument();
    expect(screen.getByTestId("composer")).toHaveAttribute("data-expanded", "false");

    await user.click(screen.getByTestId("composer-input"));
    expect(screen.getByTestId("composer")).toHaveAttribute("data-expanded", "true");
    expect(screen.queryByTestId("composer-voice")).not.toBeInTheDocument();
    expect(screen.getByTestId("composer-send")).toBeDisabled();

    await user.type(screen.getByTestId("composer-input"), "hello");
    expect(screen.getByTestId("composer-send")).toBeEnabled();
  });

  it("names the pharmacist once the composer opens, without offering a choice of one", async () => {
    const user = userEvent.setup();
    render(<ChatShell />);
    expect(screen.queryByTestId("composer-pharmacist")).not.toBeInTheDocument();

    await user.click(screen.getByTestId("composer-input"));
    const label = screen.getByTestId("composer-pharmacist");
    expect(label).toHaveTextContent("Sara Demo");
    expect(label.tagName).not.toBe("BUTTON");
  });

  it("says voice messages are not built yet instead of pretending to record", async () => {
    const user = userEvent.setup();
    render(<ChatShell />);
    await user.click(screen.getByTestId("composer-voice"));
    expect(screen.getByTestId("voice-notice")).toHaveTextContent(/not built yet/i);
  });

  it("opens the chosen service card as soon as it is chosen, without submitting it", async () => {
    const user = userEvent.setup();
    render(<ChatShell />);

    await user.type(screen.getByTestId("composer-input"), "Running out on Friday");
    await user.click(screen.getByTestId("open-service-menu"));
    await user.click(await screen.findByTestId("service-option-REFILL"));

    // One tap: no chip and no Send press in between.
    const card = await screen.findByTestId("service-card-REFILL");
    expect(card).toHaveAttribute("data-phase", "input");
    expect(within(card).getByTestId("not-submitted-badge")).toBeInTheDocument();
    expect(screen.queryByTestId("service-chip")).not.toBeInTheDocument();
    // What was typed travels with the card and leaves the composer.
    expect(screen.getByTestId("composer-input")).toHaveValue("");
  });


  it("discards an open card only after an explicit confirmation", async () => {
    const user = userEvent.setup();
    render(<ChatShell />);
    await openRefillCard(user);

    const card = await screen.findByTestId("service-card-REFILL");
    await user.click(within(card).getByRole("button", { name: /discard/i }));

    // Cancelling keeps the card.
    await user.click(await screen.findByRole("button", { name: /keep filling it in/i }));
    expect(screen.getByTestId("service-card-REFILL")).toBeInTheDocument();

    await user.click(
      within(screen.getByTestId("service-card-REFILL")).getByRole("button", { name: /discard/i }),
    );
    await user.click(await screen.findByTestId("discard-confirm"));

    await waitFor(() => expect(screen.queryByTestId("service-card-REFILL")).not.toBeInTheDocument());
    expect(screen.queryByTestId("timeline-empty")).not.toBeInTheDocument();
    expect(screen.getByTestId("composer-input")).toBeInTheDocument();
  });

  it("walks refill from prescriptions to pickup, then delivery details", async () => {
    const user = userEvent.setup();
    render(
      <ChatShell
        savedDelivery={{ phone: "613 555 0199", address: "10 Main Street", notes: "Buzzer 4" }}
      />,
    );
    await openRefillCard(user);

    expect(screen.getByText(/which prescriptions/i)).toBeInTheDocument();
    expect(screen.queryByText(/has not been built yet/i)).not.toBeInTheDocument();

    await user.type(screen.getByTestId("refill-value"), "Atorvastatin");
    await user.click(screen.getByTestId("refill-add"));
    await user.click(screen.getByTestId("refill-kind-number"));
    await user.type(screen.getByTestId("refill-value"), "RX100");
    await user.click(screen.getByTestId("refill-add"));
    expect(screen.getByTestId("refill-prescriptions")).toHaveTextContent("Atorvastatin");
    expect(screen.getByTestId("refill-prescriptions")).toHaveTextContent("RX100");

    await user.click(screen.getByTestId("refill-send"));
    await user.click(screen.getByTestId("refill-pickup"));
    await user.click(screen.getByTestId("refill-advance"));
    expect(screen.getByTestId("refill-pickup-message")).toHaveTextContent(/ready for pickup/i);
    expect(JSON.stringify(window.localStorage)).not.toContain("Atorvastatin");

    await user.click(screen.getByTestId("refill-delivery"));
    const delivery = screen.getByTestId("refill-delivery-card");
    expect(delivery).toHaveTextContent(/phone number and address we have for you/i);
    expect(delivery).toHaveTextContent("613 555 0199");
    expect(delivery).toHaveTextContent("10 Main Street");
    expect(delivery).toHaveTextContent("Buzzer 4");
    expect(screen.queryByTestId("refill-phone")).not.toBeInTheDocument();
    expect(screen.getByTestId("refill-confirm")).toBeEnabled();

    await user.click(screen.getByTestId("refill-edit"));
    expect(screen.getByTestId("refill-phone")).toHaveValue("613 555 0199");
    expect(screen.getByTestId("refill-address")).toHaveValue("10 Main Street");
    expect(screen.getByTestId("refill-notes")).toHaveValue("Buzzer 4");
    await user.clear(screen.getByTestId("refill-phone"));
    await user.type(screen.getByTestId("refill-phone"), "613 555 0101");
    await user.clear(screen.getByTestId("refill-address"));
    await user.type(screen.getByTestId("refill-address"), "22 Oak Avenue");
    await user.clear(screen.getByTestId("refill-notes"));
    await user.type(screen.getByTestId("refill-notes"), "Leave with neighbour");
    await user.click(screen.getByTestId("refill-confirm"));

    expect(screen.getByTestId("refill-confirmed")).toHaveTextContent(/these details are correct/i);
    expect(screen.getByTestId("refill-delivery-card")).toHaveTextContent("613 555 0101");
    expect(screen.getByTestId("refill-delivery-card")).toHaveTextContent("22 Oak Avenue");
    expect(screen.getByTestId("refill-delivery-card")).toHaveTextContent("Leave with neighbour");

    await user.click(screen.getByTestId("refill-edit"));
    expect(screen.getByTestId("refill-phone")).toHaveValue("613 555 0101");
    expect(screen.getByTestId("refill-address")).toHaveValue("22 Oak Avenue");
    expect(screen.getByTestId("refill-notes")).toHaveValue("Leave with neighbour");
  });

  it("leaves delivery fields blank for a patient with nothing saved, and still lets them type", async () => {
    const user = userEvent.setup();
    render(<ChatShell />);
    await openRefillCard(user);
    await user.type(screen.getByTestId("refill-value"), "Atorvastatin");
    await user.click(screen.getByTestId("refill-add"));
    await user.click(screen.getByTestId("refill-send"));
    await user.click(screen.getByTestId("refill-delivery"));
    expect(screen.getByTestId("refill-advance")).toHaveTextContent("Next");
    await user.click(screen.getByTestId("refill-advance"));

    expect(screen.getByText(/add a phone number, an address, and any notes/i)).toBeInTheDocument();
    expect(screen.getByTestId("refill-phone")).toHaveValue("");
    expect(screen.getByTestId("refill-address")).toHaveValue("");
    expect(screen.getByTestId("refill-notes")).toHaveValue("");

    await user.type(screen.getByTestId("refill-phone"), "613 555 0100");
    await user.type(screen.getByTestId("refill-address"), "18 Elm Street");
    expect(screen.getByTestId("refill-phone")).toHaveValue("613 555 0100");
    expect(screen.getByTestId("refill-address")).toHaveValue("18 Elm Street");
  });

  it("walks a transfer from one active source through the other pharmacy to delivery", async () => {
    const user = userEvent.setup();
    render(
      <ChatShell
        savedDelivery={{ phone: "613 555 0199", address: "10 Main Street", notes: "Buzzer 4" }}
      />,
    );
    await user.click(screen.getByTestId("open-service-menu"));
    await user.click(await screen.findByTestId("service-option-TRANSFER"));

    expect(await screen.findByTestId("transfer-source")).toBeInTheDocument();
    expect(screen.queryByText(/has not been built yet/i)).not.toBeInTheDocument();

    await user.click(screen.getByTestId("transfer-source-number"));
    await user.type(screen.getByTestId("transfer-value"), "RX100");
    await user.click(screen.getByTestId("transfer-add"));
    expect(screen.getByTestId("transfer-items")).toHaveTextContent("RX100");

    await user.click(screen.getByTestId("transfer-source-name"));
    expect(screen.queryByTestId("transfer-items")).not.toBeInTheDocument();
    await user.type(screen.getByTestId("transfer-value"), "Atorvastatin");
    await user.click(screen.getByTestId("transfer-add"));
    await user.click(screen.getByTestId("transfer-send-source"));

    await user.click(screen.getByTestId("transfer-pharmacy-details"));
    await user.type(screen.getByTestId("transfer-pharmacy-name"), "Riverside Pharmacy");
    await user.type(screen.getByTestId("transfer-pharmacy-phone"), "613 555 0100");
    await user.type(screen.getByTestId("transfer-pharmacy-address"), "4 River Road");
    await user.click(screen.getByTestId("transfer-pharmacy-search"));
    expect(screen.queryByTestId("transfer-pharmacy-phone")).not.toBeInTheDocument();
    await user.click(screen.getByTestId("transfer-send-pharmacy"));
    expect(screen.getByTestId("transfer-pharmacy-summary")).toHaveTextContent("Riverside Pharmacy");
    expect(screen.getByTestId("transfer-pharmacy-summary")).not.toHaveTextContent("4 River Road");

    await user.click(screen.getByTestId("transfer-pickup"));
    await user.click(screen.getByTestId("transfer-advance"));
    expect(screen.getByTestId("transfer-pickup-message")).toHaveTextContent(/ready for pickup/i);
    await user.click(screen.getByTestId("transfer-delivery"));
    expect(screen.getByTestId("transfer-delivery-card")).toHaveTextContent("613 555 0199");
    expect(screen.getByTestId("transfer-delivery-card")).toHaveTextContent("10 Main Street");
    expect(screen.queryByTestId("transfer-phone")).not.toBeInTheDocument();
    await user.click(screen.getByTestId("transfer-confirm"));
    expect(screen.getByTestId("transfer-confirmed")).toBeInTheDocument();
    expect(JSON.stringify(window.localStorage)).not.toContain("Atorvastatin");
    expect(JSON.stringify(window.localStorage)).not.toContain("Riverside Pharmacy");
  });

  it("walks an uploaded prescription from one choice and one photo to delivery", async () => {
    const user = userEvent.setup();
    render(
      <ChatShell
        savedDelivery={{ phone: "613 555 0199", address: "10 Main Street", notes: "Buzzer 4" }}
      />,
    );
    await user.click(screen.getByTestId("open-service-menu"));
    await user.click(await screen.findByTestId("service-option-NEW_PRESCRIPTION"));

    expect(await screen.findByTestId("prescription-kind")).toBeInTheDocument();
    expect(screen.queryByText(/has not been built yet/i)).not.toBeInTheDocument();

    await user.click(screen.getByTestId("prescription-kind-renewal"));
    expect(screen.getByTestId("prescription-kind-renewal")).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByTestId("prescription-kind-new"));
    expect(screen.getByTestId("prescription-kind-renewal")).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByTestId("prescription-kind-new")).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByTestId("prescription-send-kind"));

    await user.click(screen.getByTestId("prescription-mode-upload"));
    const upload = new File(["pdf"], "script.pdf", { type: "application/pdf" });
    await user.upload(screen.getByTestId("prescription-file"), upload);
    expect(screen.getByTestId("prescription-file-name")).toHaveTextContent("script.pdf");

    await user.click(screen.getByTestId("prescription-mode-camera"));
    expect(screen.queryByTestId("prescription-file-name")).not.toBeInTheDocument();
    const previousCreate = URL.createObjectURL;
    const previousRevoke = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => "blob:prescription-preview");
    URL.revokeObjectURL = vi.fn();
    const photo = new File(["jpg"], "script.jpg", { type: "image/jpeg" });
    await user.upload(screen.getByTestId("prescription-file"), photo);
    expect(screen.getByTestId("prescription-file-name")).toHaveTextContent("script.jpg");
    expect(screen.getByTestId("prescription-preview")).toHaveAttribute("src", "blob:prescription-preview");
    URL.createObjectURL = previousCreate;
    URL.revokeObjectURL = previousRevoke;
    await user.click(screen.getByTestId("prescription-send-photo"));

    await user.click(screen.getByTestId("prescription-pickup"));
    await user.click(screen.getByTestId("prescription-advance"));
    expect(screen.getByTestId("prescription-pickup-message")).toHaveTextContent(/ready for pickup/i);
    await user.click(screen.getByTestId("prescription-delivery"));
    expect(screen.getByTestId("prescription-delivery-card")).toHaveTextContent("613 555 0199");
    expect(screen.getByTestId("prescription-delivery-card")).toHaveTextContent("10 Main Street");
    await user.click(screen.getByTestId("prescription-confirm"));
    expect(screen.getByTestId("prescription-confirmed")).toBeInTheDocument();
    expect(JSON.stringify(window.localStorage)).not.toContain("script.jpg");
  });

  it("joins a vaccine pool inside the chat and keeps a live vaccine card", async () => {
    const user = userEvent.setup();
    render(<ChatShell />);
    await openService(user, "VACCINE");
    await user.click(await screen.findByTestId("vaccine-option-pfizer-vial"));
    const submit = screen.getByTestId("vaccine-submit");
    expect(submit).toBeDisabled();
    await user.type(screen.getByTestId("vaccine-name"), "Pat Doe");
    await user.type(screen.getByTestId("vaccine-email"), "pat@example.test");
    await user.type(screen.getByTestId("vaccine-phone"), "613 555 0199");
    expect(submit).toBeDisabled();
    await user.click(screen.getByTestId("vaccine-consent"));
    await user.click(submit);
    expect(await screen.findByTestId("vaccine-booked")).toHaveTextContent(/in the pool/i);
    const place = await screen.findByTestId("vaccine-pool-place");
    expect(place).toHaveTextContent("#1 in line");
    expect(place).toHaveTextContent("1/6 in the pool");
    expect(screen.queryByText(/has not been built yet/i)).not.toBeInTheDocument();
  });

  it("walks acne through its Yes / No cards and About you, and stops on a Yes", async () => {
    const user = userEvent.setup();
    render(<ChatShell />);
    await openService(user, "MINOR_AILMENT");
    await user.selectOptions(screen.getByTestId("minor-ailment-condition"), "acne");
    await user.click(screen.getByTestId("minor-ailment-submit"));

    await user.click(await screen.findByTestId("answer-acne-urgent-no"));
    await user.click(screen.getByTestId("screening-next-acne-urgent"));
    expect(await screen.findByTestId("question-acne-symptoms")).toHaveTextContent("Persistent redness or flushing of your face");
    await user.click(screen.getByTestId("answer-acne-symptoms-yes"));
    expect(await screen.findByTestId("minor-ailment-refer")).toHaveTextContent(/see your doctor/i);
    expect(screen.getByTestId("minor-ailment-stopped")).toHaveTextContent(/doctor referral recommended/i);
    expect(screen.getByTestId("minor-ailment-stopped")).toHaveTextContent(/nothing was sent/i);

    await user.click(screen.getByTestId("minor-ailment-undo"));
    await user.click(screen.getByTestId("answer-acne-symptoms-no"));
    await user.click(screen.getByTestId("screening-next-acne-symptoms"));
    for (const id of ["acne-medication", "acne-distress", "acne-oral"]) await user.click(await screen.findByTestId(`answer-${id}-no`));
    expect(screen.getByTestId("screening-next-acne-more")).toBeDisabled();
    await user.click(screen.getByTestId("answer-acne-treatment-failure-no"));
    await user.click(screen.getByTestId("screening-next-acne-more"));

    const send = await screen.findByTestId("minor-ailment-send");
    expect(send).toBeDisabled();
    await user.type(screen.getByTestId("about-dob"), "2006-04-10");
    await user.selectOptions(screen.getByTestId("about-gender"), "female");
    expect(send).toBeDisabled();
    await user.click(screen.getByTestId("about-pregnant-no"));
    await user.click(screen.getByTestId("about-planning-no"));
    expect(send).toBeDisabled();
    await user.click(screen.getByTestId("about-breastfeeding-no"));
    await user.click(send);
    // The demo has no pharmacy, so it says plainly that nothing was sent.
    expect(await screen.findByTestId("minor-ailment-sent")).toHaveTextContent(/not sent yet|sending/i);
  });

  it("sends a patient with sudden deep bumps and fever to urgent care", async () => {
    const user = userEvent.setup();
    render(<ChatShell />);
    await openService(user, "MINOR_AILMENT");
    await user.selectOptions(screen.getByTestId("minor-ailment-condition"), "acne");
    await user.click(screen.getByTestId("minor-ailment-submit"));
    await user.click(await screen.findByTestId("answer-acne-urgent-yes"));
    expect(await screen.findByTestId("minor-ailment-urgent")).toHaveTextContent(/emergency department/i);
  });

  it("asks for a video call at a time that suits the patient", async () => {
    const user = userEvent.setup();
    render(<ChatShell />);
    await openService(user, "VIDEO_CALL");
    const card = await screen.findByTestId("video-card");
    await user.click(within(card).getByTestId("video-time"));
    expect(within(card).getByTestId("video-request")).toBeDisabled();
    await user.type(within(card).getByTestId("video-time-text"), "after 3 PM");
    await user.click(within(card).getByTestId("video-request"));
    const requested = await within(card).findByTestId("video-requested");
    expect(requested).toHaveTextContent("Video call requested");
    expect(requested).toHaveTextContent("after 3 PM");
    await user.click(within(card).getByTestId("video-cancel"));
    expect(await within(card).findByTestId("video-request")).toBeInTheDocument();
  });

  it("asks a Flu High Dose patient to confirm they are 65 or older", async () => {
    const user = userEvent.setup();
    render(<ChatShell />);
    await openService(user, "VACCINE");
    await user.click(await screen.findByTestId("vaccine-option-flu-high-dose"));
    const days = await screen.findAllByTestId(/^vaccine-day-/);
    await user.click(days[0]);
    await user.type(screen.getByTestId("vaccine-name"), "Ann Lee");
    await user.type(screen.getByTestId("vaccine-email"), "ann@example.test");
    await user.type(screen.getByTestId("vaccine-phone"), "613 555 0188");
    await user.click(screen.getByTestId("vaccine-consent"));
    expect(screen.getByTestId("vaccine-submit")).toBeDisabled();
    await user.click(screen.getByTestId("vaccine-senior"));
    await user.click(screen.getByTestId("vaccine-submit"));
    expect(await screen.findByTestId("vaccine-booked")).toHaveTextContent(/booked/i);
    expect(await screen.findByTestId("vaccine-booking-row")).toHaveTextContent(/Confirmation/);
  });

  it("opens an OTC search card instead of a placeholder", async () => {
    const user = userEvent.setup();
    render(<ChatShell />);
    await user.click(screen.getByTestId("open-service-menu"));
    await user.click(await screen.findByTestId("service-option-SHOP"));
    const card = await screen.findByTestId("service-card-SHOP");
    expect(card).toHaveTextContent(/what are you looking for/i);
    expect(within(card).getByTestId("otc-query")).toHaveAttribute("placeholder", "Product name or condition");
    expect(within(card).getByTestId("otc-query")).toBeInTheDocument();
    expect(card).not.toHaveTextContent(/has not been built yet/i);
    expect(card).toHaveTextContent(/not submitted/i);
  });

  it("lets the patient choose one Ontario minor ailment without submitting it", async () => {
    const user = userEvent.setup();
    render(<ChatShell />);
    await user.click(screen.getByTestId("open-service-menu"));
    await user.click(await screen.findByTestId("service-option-MINOR_AILMENT"));
    const card = await screen.findByTestId("service-card-MINOR_AILMENT");
    const select = within(card).getByTestId("minor-ailment-condition");
    expect(select.querySelectorAll("option")).toHaveLength(29);
    expect(within(card).getByTestId("minor-ailment-submit")).toBeDisabled();
    expect(within(card).getByTestId("minor-ailment-submit")).toHaveTextContent("Next");
    await user.selectOptions(select, "uti");
    expect(select).toHaveValue("uti");
    expect(card).toHaveTextContent("Urinary tract infections (uncomplicated)");
    expect(card).toHaveTextContent(/not submitted/i);
    expect(card).not.toHaveTextContent(/has not been built yet/i);

    // UTI's own Yes / No cards, then About you.
    await user.click(within(card).getByTestId("minor-ailment-submit"));
    expect(card).toHaveAttribute("data-progress", "completed");
    for (const [cardId, questions] of [
      ["uti-red-flags", ["uti-red-flags"]],
      ["uti-health", ["uti-conditions"]],
      ["uti-more", ["uti-male-at-birth", "uti-first-ever", "uti-last-month", "uti-recurrent", "uti-medicine", "uti-newborn"]],
    ] as const) {
      for (const question of questions) await user.click(await screen.findByTestId(`answer-${question}-no`));
      await user.click(screen.getByTestId(`screening-next-${cardId}`));
    }
    await user.type(await screen.findByTestId("about-dob"), "1985-11-20");
    await user.selectOptions(screen.getByTestId("about-gender"), "male");
    expect(screen.queryByTestId("about-pregnant-yes")).not.toBeInTheDocument();
    await user.click(screen.getByTestId("minor-ailment-send"));
    // With no pharmacy connected, the card never claims the pharmacy has it.
    expect(await screen.findByTestId("submission-failed")).toHaveTextContent(/not connected to the pharmacy/i);
    expect(screen.getByTestId("minor-ailment-sent")).toHaveTextContent(/not sent yet/i);
    expect(within(card).queryByTestId("minor-ailment-submit")).not.toBeInTheDocument();
  });

  it("keeps an unbuilt service as a placeholder", async () => {
    const user = userEvent.setup();
    render(<ChatShell />);
    await user.click(screen.getByTestId("open-service-menu"));
    await user.click(await screen.findByTestId("service-option-COPAY"));
    expect(await screen.findByTestId("service-card-COPAY")).toHaveTextContent(/has not been built yet/i);
  });

  it("sends one message for a double tap on Send", async () => {
    const user = userEvent.setup();
    render(<ChatShell />);

    await user.type(screen.getByTestId("composer-input"), "hello");
    const send = screen.getByTestId("composer-send");
    await user.dblClick(send);

    await waitFor(() => expect(screen.getAllByText("hello")).toHaveLength(1));
  });

  it("leaves the home screen clear of preview, sign-in, and welcome copy", () => {
    render(<ChatShell />);
    expect(screen.queryByText(/development preview/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/nothing was delivered/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/sign in to send/i)).not.toBeInTheDocument();
    expect(screen.queryByText("Sara Demo")).not.toBeInTheDocument();
    expect(screen.queryByText("Welcome to Medixly")).not.toBeInTheDocument();
  });

  it("labels the day above the conversation, once per day", async () => {
    const user = userEvent.setup();
    render(<ChatShell />);
    await user.type(screen.getByTestId("composer-input"), "first{Enter}");
    await user.type(screen.getByTestId("composer-input"), "second{Enter}");
    const dividers = await screen.findAllByTestId("day-divider");
    expect(dividers).toHaveLength(1);
    expect(dividers[0]).toHaveTextContent("Today");
  });
});


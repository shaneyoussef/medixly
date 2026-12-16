import { describe, expect, it } from "vitest";
import { chatReducer, initialChatState, readyToSubmit, type ServiceCardEntry } from "@/lib/chat/state";
import { ageInMonths, ageOn, MINOR_AILMENT_SCREENING, screeningQuestion, visibleCards } from "@/lib/chat/minorAilmentScreening";
import { buildRequestDetails } from "@/lib/requests/details";
import {
  ONTARIO_MINOR_AILMENTS,
  chooseMinorAilment,
  initialMinorAilmentState,
  submitMinorAilment,
  AGE_STOP,
  PREGNANCY_STOP,
  aboutComplete,
  stopDetails,
  todayInOntario,
  type AboutPatient,
} from "@/lib/chat/minorAilment";

describe("Ontario minor ailments", () => {
  it("lists the 28 conditions a pharmacist may assess, each once", () => {
    expect(ONTARIO_MINOR_AILMENTS).toHaveLength(28);
    expect(new Set(ONTARIO_MINOR_AILMENTS.map((condition) => condition.id)).size).toBe(28);
    expect(new Set(ONTARIO_MINOR_AILMENTS.map((condition) => condition.label)).size).toBe(28);
    expect(ONTARIO_MINOR_AILMENTS.map((condition) => condition.label)).toEqual(
      [...ONTARIO_MINOR_AILMENTS.map((condition) => condition.label)].sort((a, b) => a.localeCompare(b)),
    );
  });

  it("keeps the wart exclusion and does not add a condition outside the list", () => {
    const labels = ONTARIO_MINOR_AILMENTS.map((condition) => condition.label).join(" ");
    expect(labels).toContain("not on the face or genitals");
    expect(labels).not.toMatch(/strep throat/i);
  });

  it("stores one chosen condition on the open card and refuses anything else", () => {
    const opened = chatReducer(
      chatReducer(initialChatState, { type: "SELECT_SERVICE", serviceId: "MINOR_AILMENT" }),
      { type: "SEND", id: "c1", at: 1000 },
    );
    const chosen = chatReducer(opened, { type: "MINOR_AILMENT_CHOOSE", id: "c1", conditionId: "uti" });
    const card = chosen.entries[0] as ServiceCardEntry;
    expect(card.status).toBe("open");
    expect(card.requestId).toBeNull();
    expect(card.minorAilment).toMatchObject({ conditionId: "uti", step: "condition", submitted: false });

    const refused = chatReducer(chosen, {
      type: "MINOR_AILMENT_CHOOSE",
      id: "c1",
      conditionId: "strep-throat",
    });
    expect(refused).toBe(chosen);
    expect(chooseMinorAilment(initialMinorAilmentState(), "not-a-condition")).toBeNull();
    expect(submitMinorAilment(initialMinorAilmentState())).toBeNull();
  });

  it("waits for a condition, and every condition has its own questions", () => {
    const opened = chatReducer(
      chatReducer(initialChatState, { type: "SELECT_SERVICE", serviceId: "MINOR_AILMENT" }),
      { type: "SEND", id: "c1", at: 1000 },
    );
    const empty = chatReducer(opened, { type: "MINOR_AILMENT_SUBMIT", id: "c1" });
    expect(empty).toBe(opened);

    // Every Ontario minor ailment has its own questions from its assessment form.
    expect(ONTARIO_MINOR_AILMENTS.filter((condition) => !MINOR_AILMENT_SCREENING[condition.id]).map((c) => c.id)).toEqual([]);
  });
});

describe("acne safety questions", () => {
  function open() {
    let state = chatReducer(
      chatReducer(initialChatState, { type: "SELECT_SERVICE", serviceId: "MINOR_AILMENT" }),
      { type: "SEND", id: "c1", at: 1000 },
    );
    state = chatReducer(state, { type: "MINOR_AILMENT_CHOOSE", id: "c1", conditionId: "acne" });
    return chatReducer(state, { type: "MINOR_AILMENT_SUBMIT", id: "c1" });
  }
  type State = ReturnType<typeof open>;
  const card = (state: State) => state.entries[0] as ServiceCardEntry;
  const answer = (state: State, questionId: string, value: "yes" | "no") =>
    chatReducer(state, { type: "MINOR_AILMENT_ANSWER", id: "c1", questionId, answer: value });
  const next = (state: State) => chatReducer(state, { type: "MINOR_AILMENT_SUBMIT", id: "c1" });
  const about = (state: State, change: Partial<AboutPatient>) =>
    chatReducer(state, { type: "MINOR_AILMENT_ABOUT", id: "c1", change });

  function allNo() {
    let state = next(answer(open(), "acne-urgent", "no"));
    state = next(answer(state, "acne-symptoms", "no"));
    for (const id of ["acne-medication", "acne-distress", "acne-oral", "acne-treatment-failure"]) state = answer(state, id, "no");
    return next(state);
  }

  it("asks the questions card by card, then About you, and sends only when every answer is No", () => {
    let state = open();
    expect(card(state).minorAilment).toMatchObject({ step: "screening", cardIndex: 0 });
    expect(next(state)).toBe(state);

    state = allNo();
    expect(card(state).minorAilment).toMatchObject({ step: "about" });
    expect(readyToSubmit(card(state))).toBe(false);
    state = about(state, { dateOfBirth: "2008-03-02", gender: "female" });
    expect(next(state)).toBe(state);
    state = about(state, { pregnant: "no", planningPregnancy: "yes" });
    expect(next(state)).toBe(state);
    state = next(about(state, { breastfeeding: "yes" }));
    expect(card(state).minorAilment).toMatchObject({ step: "sent", submitted: true });
    expect(readyToSubmit(card(state))).toBe(true);

    const details = buildRequestDetails(card(state));
    const safety = details.sections.find((section) => section.title === "Safety questions");
    expect(safety?.rows.filter((row) => row.value === "No")).toHaveLength(6);
    expect(safety?.rows.find((row) => row.label.startsWith("Do you have any of these symptoms?"))?.label).toContain(
      "Tiny white cysts around your eyes",
    );
    const patient = details.sections.find((section) => section.title === "About the patient");
    expect(patient?.rows.map((row) => row.value)).toEqual([expect.stringMatching(/^2008-03-02 \(\d+ years\)$/), "Female", "No", "Yes", "Yes"]);
  });

  it("stops at the first Yes, sends nothing, and can be undone", () => {
    let state = answer(open(), "acne-urgent", "yes");
    expect(card(state).minorAilment).toMatchObject({ step: "stopped", stoppedBy: "acne-urgent", submitted: false });
    expect(readyToSubmit(card(state))).toBe(false);
    expect(screeningQuestion("acne", "acne-urgent")?.stop).toBe("urgent");
    expect(next(state)).toBe(state);

    state = chatReducer(state, { type: "MINOR_AILMENT_UNDO_STOP", id: "c1" });
    expect(card(state).minorAilment).toMatchObject({ step: "screening", stoppedBy: null, answers: {} });
    state = chatReducer(state, { type: "MINOR_AILMENT_BACK", id: "c1" });
    expect(card(state).minorAilment).toMatchObject({ step: "condition" });
  });

  it("refers a child younger than 9 from the date of birth", () => {
    const today = todayInOntario();
    const eightYearsAgo = `${Number(today.slice(0, 4)) - 8}${today.slice(4)}`;
    let state = about(allNo(), { dateOfBirth: eightYearsAgo, gender: "male" });
    state = next(state);
    expect(card(state).minorAilment).toMatchObject({ step: "stopped", stoppedBy: AGE_STOP, submitted: false });
    state = chatReducer(state, { type: "MINOR_AILMENT_UNDO_STOP", id: "c1" });
    expect(card(state).minorAilment).toMatchObject({ step: "about" });
  });

  it("does not ask a male patient about pregnancy", () => {
    const state = about(allNo(), { dateOfBirth: "1990-01-01", gender: "male", pregnant: "yes", breastfeeding: "yes" });
    expect(card(state).minorAilment?.about).toMatchObject({ pregnant: null, planningPregnancy: null, breastfeeding: null });
    expect(ageOn("2000-06-15", "2026-06-14")).toBe(25);
    expect(ageOn("2000-06-15", "2026-06-15")).toBe(26);
  });

  it("keeps every screening question a stop on Yes", () => {
    for (const screeningCard of MINOR_AILMENT_SCREENING.acne!.cards) {
      for (const question of screeningCard.questions) expect(["refer", "urgent"]).toContain(question.stop);
    }
  });
});

describe("allergic rhinitis questions", () => {
  function open() {
    let state = chatReducer(
      chatReducer(initialChatState, { type: "SELECT_SERVICE", serviceId: "MINOR_AILMENT" }),
      { type: "SEND", id: "c1", at: 1000 },
    );
    state = chatReducer(state, { type: "MINOR_AILMENT_CHOOSE", id: "c1", conditionId: "allergic-rhinitis" });
    return chatReducer(state, { type: "MINOR_AILMENT_SUBMIT", id: "c1" });
  }
  type State = ReturnType<typeof open>;
  const card = (state: State) => (state.entries[0] as ServiceCardEntry).minorAilment;
  const answer = (state: State, questionId: string, value: "yes" | "no") =>
    chatReducer(state, { type: "MINOR_AILMENT_ANSWER", id: "c1", questionId, answer: value });
  const next = (state: State) => chatReducer(state, { type: "MINOR_AILMENT_SUBMIT", id: "c1" });
  const about = (state: State, change: Partial<AboutPatient>) =>
    chatReducer(state, { type: "MINOR_AILMENT_ABOUT", id: "c1", change });

  function allNo() {
    let state = next(answer(open(), "rhinitis-red-flags", "no"));
    state = next(answer(state, "rhinitis-conditions", "no"));
    state = answer(answer(state, "rhinitis-new-medicine", "no"), "rhinitis-treatment-failure", "no");
    return next(state);
  }

  it("refers on a red flag symptom", () => {
    expect(card(answer(open(), "rhinitis-red-flags", "yes"))).toMatchObject({ step: "stopped", stoppedBy: "rhinitis-red-flags" });
  });

  it("refers pregnancy, but not breastfeeding alone", () => {
    const base = about(allNo(), { dateOfBirth: "1995-07-01", gender: "female" });
    const pregnant = next(about(base, { pregnant: "yes", planningPregnancy: "no", breastfeeding: "no" }));
    expect(card(pregnant)).toMatchObject({ step: "stopped", stoppedBy: PREGNANCY_STOP, submitted: false });
    expect(card(chatReducer(pregnant, { type: "MINOR_AILMENT_UNDO_STOP", id: "c1" }))).toMatchObject({ step: "about" });
    const feeding = next(about(base, { pregnant: "no", planningPregnancy: "yes", breastfeeding: "yes" }));
    expect(card(feeding)).toMatchObject({ step: "sent", submitted: true });
  });

  it("refers a child younger than 2", () => {
    const today = todayInOntario();
    const oneYearAgo = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;
    const state = next(about(allNo(), { dateOfBirth: oneYearAgo, gender: "male" }));
    expect(card(state)).toMatchObject({ step: "stopped", stoppedBy: AGE_STOP });
  });

  it("does not refer pregnancy for acne", () => {
    expect(MINOR_AILMENT_SCREENING.acne?.pregnancyStop).toBeUndefined();
    expect(MINOR_AILMENT_SCREENING["allergic-rhinitis"]).toMatchObject({ minAge: 2, pregnancyStop: true });
  });
});

describe("calluses and corns questions", () => {
  it("refers on any Yes and treats pregnancy as information only", () => {
    let state = chatReducer(
      chatReducer(initialChatState, { type: "SELECT_SERVICE", serviceId: "MINOR_AILMENT" }),
      { type: "SEND", id: "c1", at: 1000 },
    );
    state = chatReducer(state, { type: "MINOR_AILMENT_CHOOSE", id: "c1", conditionId: "calluses-corns" });
    state = chatReducer(state, { type: "MINOR_AILMENT_SUBMIT", id: "c1" });
    const stopped = chatReducer(state, { type: "MINOR_AILMENT_ANSWER", id: "c1", questionId: "corns-conditions", answer: "yes" });
    expect(stopped).toBe(state);
    for (const id of ["corns-red-flags", "corns-conditions", "corns-differential"]) {
      state = chatReducer(state, { type: "MINOR_AILMENT_ANSWER", id: "c1", questionId: id, answer: "no" });
      state = chatReducer(state, { type: "MINOR_AILMENT_SUBMIT", id: "c1" });
    }
    state = chatReducer(state, {
      type: "MINOR_AILMENT_ABOUT",
      id: "c1",
      change: { dateOfBirth: "1992-02-02", gender: "female", pregnant: "yes", planningPregnancy: "no", breastfeeding: "no" },
    });
    state = chatReducer(state, { type: "MINOR_AILMENT_SUBMIT", id: "c1" });
    expect((state.entries[0] as ServiceCardEntry).minorAilment).toMatchObject({ step: "sent", submitted: true });
    expect(MINOR_AILMENT_SCREENING["calluses-corns"]?.minAge).toBeUndefined();
  });
});

describe("every condition with questions", () => {
  const conditions = Object.keys(MINOR_AILMENT_SCREENING) as (keyof typeof MINOR_AILMENT_SCREENING)[];

  function opened(conditionId: string) {
    let state = chatReducer(
      chatReducer(initialChatState, { type: "SELECT_SERVICE", serviceId: "MINOR_AILMENT" }),
      { type: "SEND", id: "c1", at: 1000 },
    );
    state = chatReducer(state, { type: "MINOR_AILMENT_CHOOSE", id: "c1", conditionId });
    return chatReducer(state, { type: "MINOR_AILMENT_SUBMIT", id: "c1" });
  }

  it("uses unique question ids across all conditions", () => {
    const ids = conditions.flatMap((id) => MINOR_AILMENT_SCREENING[id]!.cards.flatMap((c) => c.questions.map((q) => q.id)));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(conditions)("%s: all No reaches About you and sends; the first Yes stops", (conditionId) => {
    const screening = MINOR_AILMENT_SCREENING[conditionId]!;
    let state = opened(conditionId);
    const minor = () => (state.entries[0] as ServiceCardEntry).minorAilment!;
    let checkedStop = false;
    while (minor().step === "screening") {
      const card = visibleCards(screening, minor().answers)[minor().cardIndex];
      for (const question of card.questions) {
        if (question.stop && !checkedStop) {
          const stopped = chatReducer(state, { type: "MINOR_AILMENT_ANSWER", id: "c1", questionId: question.id, answer: "yes" });
          expect((stopped.entries[0] as ServiceCardEntry).minorAilment).toMatchObject({ step: "stopped", stoppedBy: question.id });
          checkedStop = true;
        }
        if (question.choices) {
          // The mildest choice of a scored question.
          state = chatReducer(state, { type: "MINOR_AILMENT_SCORE", id: "c1", questionId: question.id, value: question.choices[0].value });
          continue;
        }
        // Branch questions take Yes so every optional card is walked too.
        const answer = question.stop ? "no" : "yes";
        state = chatReducer(state, { type: "MINOR_AILMENT_ANSWER", id: "c1", questionId: question.id, answer });
      }
      const before = state;
      state = chatReducer(state, { type: "MINOR_AILMENT_SUBMIT", id: "c1" });
      expect(state).not.toBe(before);
    }
    expect(checkedStop).toBe(true);
    expect(minor().step).toBe("about");
    state = chatReducer(state, {
      type: "MINOR_AILMENT_ABOUT",
      id: "c1",
      change: {
        dateOfBirth: "1990-01-01",
        gender: "female",
        pregnant: screening.pregnancyRequired ? "yes" : "no",
        planningPregnancy: "no",
        breastfeeding: "no",
      },
    });
    state = chatReducer(state, { type: "MINOR_AILMENT_SUBMIT", id: "c1" });
    expect(minor()).toMatchObject({ step: "sent", submitted: true });
    expect(readyToSubmit(state.entries[0] as ServiceCardEntry)).toBe(true);
    expect(chatReducer(state, { type: "MINOR_AILMENT_CHOOSE", id: "c1", conditionId: "acne" })).toBe(state);
  });

  function walkTo(conditionId: string, stopAtCard: string) {
    const screening = MINOR_AILMENT_SCREENING[conditionId as keyof typeof MINOR_AILMENT_SCREENING]!;
    let state = opened(conditionId);
    for (;;) {
      const minor = (state.entries[0] as ServiceCardEntry).minorAilment!;
      const card = visibleCards(screening, minor.answers)[minor.cardIndex];
      if (card.id === stopAtCard) return state;
      for (const question of card.questions) {
        state = chatReducer(state, { type: "MINOR_AILMENT_ANSWER", id: "c1", questionId: question.id, answer: "no" });
      }
      state = chatReducer(state, { type: "MINOR_AILMENT_SUBMIT", id: "c1" });
    }
  }

  it("scores the PUQE: 7 to 12 refers, 13 or more is an emergency, 6 or less continues", () => {
    const at = walkTo("nausea-pregnancy", "nvp-puqe");
    const score = (values: [number, number, number]) => {
      let state = at;
      ["nvp-puqe-nausea", "nvp-puqe-vomiting", "nvp-puqe-retching"].forEach((questionId, index) => {
        state = chatReducer(state, { type: "MINOR_AILMENT_SCORE", id: "c1", questionId, value: values[index] });
      });
      state = chatReducer(state, { type: "MINOR_AILMENT_SUBMIT", id: "c1" });
      const minor = (state.entries[0] as ServiceCardEntry).minorAilment!;
      return { minor, stop: stopDetails(minor) };
    };
    expect(score([2, 2, 2]).minor.step).toBe("screening");
    expect(score([3, 2, 2]).stop).toMatchObject({ level: "refer", kind: "score" });
    expect(score([5, 4, 4]).stop).toMatchObject({ level: "urgent", kind: "score" });
  });

  it("tells a tick bite past 72 hours to watch for symptoms instead", () => {
    const state = chatReducer(opened("tick-bites"), { type: "MINOR_AILMENT_ANSWER", id: "c1", questionId: "tick-too-late", answer: "yes" });
    expect(stopDetails((state.entries[0] as ServiceCardEntry).minorAilment!)).toMatchObject({ level: "monitor", kind: "question" });
  });

  it("refers thrush between ages 1 and 64 without a recent antibiotic or steroid inhaler", () => {
    const thrush = MINOR_AILMENT_SCREENING["oral-thrush"]!.ageCheck!;
    expect(thrush.stops(30, { "thrush-trigger": "no" })).toBe(true);
    expect(thrush.stops(30, { "thrush-trigger": "yes" })).toBe(false);
    expect(thrush.stops(0, { "thrush-trigger": "no" })).toBe(false);
    expect(thrush.stops(70, { "thrush-trigger": "no" })).toBe(false);
  });

  it("stops nausea of pregnancy without a confirmed pregnancy", () => {
    const today = todayInOntario();
    expect(aboutComplete({ dateOfBirth: "1995-01-01", gender: "female", pregnant: "no", planningPregnancy: null, breastfeeding: "no" }, today, false, true)).toBe(true);
    expect(MINOR_AILMENT_SCREENING["nausea-pregnancy"]?.pregnancyRequired?.message).toMatch(/pregnancy test/);
  });

  it("asks the contact-dermatitis question only when the rash followed contact", () => {
    const dermatitis = MINOR_AILMENT_SCREENING.dermatitis!;
    expect(visibleCards(dermatitis, { "derm-contact": "yes" }).map((c) => c.id)).toContain("derm-contact-impact");
    expect(visibleCards(dermatitis, { "derm-contact": "no" }).map((c) => c.id)).not.toContain("derm-contact-impact");
    let state = opened("dermatitis");
    state = chatReducer(state, { type: "MINOR_AILMENT_ANSWER", id: "c1", questionId: "derm-contact", answer: "yes" });
    expect((state.entries[0] as ServiceCardEntry).minorAilment?.step).toBe("screening");
  });

  it("asks a parent about the child, without pregnancy questions", () => {
    let state = opened("diaper-dermatitis");
    for (const id of ["diaper-red-flags"]) {
      state = chatReducer(state, { type: "MINOR_AILMENT_ANSWER", id: "c1", questionId: id, answer: "no" });
    }
    state = chatReducer(state, { type: "MINOR_AILMENT_SUBMIT", id: "c1" });
    for (const id of ["diaper-immune", "diaper-recurrent", "diaper-treatment-failure", "diaper-contact"]) {
      state = chatReducer(state, { type: "MINOR_AILMENT_ANSWER", id: "c1", questionId: id, answer: "no" });
    }
    state = chatReducer(state, { type: "MINOR_AILMENT_SUBMIT", id: "c1" });
    const today = todayInOntario();
    state = chatReducer(state, {
      type: "MINOR_AILMENT_ABOUT",
      id: "c1",
      change: { dateOfBirth: `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`, gender: "female" },
    });
    state = chatReducer(state, { type: "MINOR_AILMENT_SUBMIT", id: "c1" });
    const entry = state.entries[0] as ServiceCardEntry;
    expect(entry.minorAilment).toMatchObject({ step: "sent", submitted: true });
    const about = buildRequestDetails(entry).sections.find((section) => section.title.startsWith("About the child"));
    expect(about?.rows.map((row) => row.label)).toEqual(["Date of birth", "Gender"]);
  });
});

describe("ages in months", () => {
  it("refers a baby younger than 2 months for impetigo, and counts months correctly", () => {
    expect(ageInMonths("2026-08-15", "2026-10-14")).toBe(1);
    expect(ageInMonths("2026-08-15", "2026-10-15")).toBe(2);
    expect(MINOR_AILMENT_SCREENING.impetigo?.minAgeMonths).toBe(2);
  });
});

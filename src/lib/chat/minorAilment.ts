/**
 * The minor ailments a pharmacist in Ontario may assess.
 *
 * Source: Schedule 4 of O. Reg. 256/24, as published by the Ontario College of
 * Pharmacists (in effect 1 July 2026). The labels use the common name first.
 * Dry eye does not repeat the College page's misspelling of xerophthalmia.
 * Warts keep the rule that they are not on the face or genitals.
 *
 * The choice and the safety answers live on the open card until the patient
 * sends them; they are not a prescription.
 */

import {
  ageInMonths,
  ageOn,
  screeningFor,
  screeningQuestion,
  visibleCards,
  type ScreeningCard,
  type StopLevel,
} from "./minorAilmentScreening";

export const ONTARIO_MINOR_AILMENTS = [
  { id: "acne", label: "Acne (mild)" },
  { id: "allergic-rhinitis", label: "Allergic rhinitis" },
  { id: "calluses-corns", label: "Calluses and corns" },
  { id: "canker-sores", label: "Canker sores (aphthous ulcers)" },
  { id: "cold-sores", label: "Cold sores (herpes labialis)" },
  { id: "conjunctivitis", label: "Conjunctivitis (bacterial, allergic, or viral)" },
  { id: "dandruff", label: "Dandruff (seborrheic dermatitis)" },
  { id: "dermatitis", label: "Dermatitis (atopic, eczema, allergic, or contact)" },
  { id: "diaper-dermatitis", label: "Diaper dermatitis" },
  { id: "dry-eye", label: "Dry eye (dry eye disease)" },
  { id: "dysmenorrhea", label: "Dysmenorrhea (painful periods)" },
  { id: "gerd", label: "Gastroesophageal reflux disease (GERD)" },
  { id: "head-lice", label: "Head lice (pediculosis)" },
  { id: "hemorrhoids", label: "Hemorrhoids" },
  { id: "impetigo", label: "Impetigo" },
  { id: "insect-bites", label: "Insect bites and hives (urticaria)" },
  { id: "jock-itch", label: "Jock itch (tinea cruris)" },
  { id: "mild-headache", label: "Mild headache (tension-type)" },
  { id: "sprains-strains", label: "Musculoskeletal sprains and strains" },
  { id: "nasal-congestion", label: "Nasal congestion (viral rhinitis or rhinosinusitis)" },
  { id: "nausea-pregnancy", label: "Nausea and vomiting of pregnancy" },
  { id: "oral-thrush", label: "Oral thrush (candidal stomatitis)" },
  { id: "pinworms", label: "Pinworms and threadworms" },
  { id: "ringworm", label: "Ringworm (tinea corporis)" },
  { id: "tick-bites", label: "Tick bites, post-exposure prophylaxis to prevent Lyme disease" },
  { id: "uti", label: "Urinary tract infections (uncomplicated)" },
  { id: "warts", label: "Warts (common or plantar; not on the face or genitals)" },
  { id: "yeast-infection", label: "Yeast infection (vulvovaginal candidiasis)" },
] as const;

export type MinorAilmentId = (typeof ONTARIO_MINOR_AILMENTS)[number]["id"];

const IDS = new Set<string>(ONTARIO_MINOR_AILMENTS.map((condition) => condition.id));

export function isMinorAilmentId(value: string): value is MinorAilmentId {
  return IDS.has(value);
}

export function minorAilmentLabel(id: MinorAilmentId): string {
  const condition = ONTARIO_MINOR_AILMENTS.find((item) => item.id === id);
  return condition ? condition.label : id;
}

export type MinorAilmentStep = "condition" | "screening" | "about" | "stopped" | "sent";
export type MinorAilmentGender = "female" | "male" | "another" | "unsaid";

export const GENDER_OPTIONS: readonly { id: MinorAilmentGender; label: string }[] = [
  { id: "female", label: "Female" },
  { id: "male", label: "Male" },
  { id: "another", label: "Another gender" },
  { id: "unsaid", label: "Prefer not to say" },
];

/** Asked of everyone at the end, whatever the condition. */
export interface AboutPatient {
  readonly dateOfBirth: string;
  readonly gender: MinorAilmentGender | null;
  /** Pregnant, or could be pregnant. Not asked when gender is male. */
  readonly pregnant: "yes" | "no" | null;
  /** Planning to become pregnant. Not asked when gender is male. */
  readonly planningPregnancy: "yes" | "no" | null;
  /** Breast/chestfeeding. Not asked when gender is male. */
  readonly breastfeeding: "yes" | "no" | null;
}

/** The special stops from About you: too young, or pregnant where the condition refers pregnancy. */
export const AGE_STOP = "age";
export const PREGNANCY_STOP = "pregnancy";

export interface MinorAilmentState {
  readonly conditionId: MinorAilmentId | null;
  /** condition → safety questions (if any) → about you → sent; any Yes (or too young) → stopped. */
  readonly step: MinorAilmentStep;
  /** Which safety question card is open. */
  readonly cardIndex: number;
  readonly answers: Readonly<Record<string, "yes" | "no">>;
  /** Scored multiple-choice answers (for example the PUQE score). */
  readonly scores: Readonly<Record<string, number>>;
  readonly about: AboutPatient;
  /** The question whose Yes stopped the request, or AGE_STOP. */
  readonly stoppedBy: string | null;
  /** The patient finished the card; it now goes to the pharmacy. */
  readonly submitted: boolean;
}

const NO_ABOUT: AboutPatient = { dateOfBirth: "", gender: null, pregnant: null, planningPregnancy: null, breastfeeding: null };

export function initialMinorAilmentState(): MinorAilmentState {
  return {
    conditionId: null,
    step: "condition",
    cardIndex: 0,
    answers: {},
    scores: {},
    about: NO_ABOUT,
    stoppedBy: null,
    submitted: false,
  };
}

/** One condition at a time. An unknown value is refused. An empty value clears it. */
export function chooseMinorAilment(state: MinorAilmentState, conditionId: string): MinorAilmentState | null {
  if (state.submitted || state.step !== "condition") return null;
  if (conditionId === "") {
    return state.conditionId === null ? null : { ...initialMinorAilmentState() };
  }
  if (!isMinorAilmentId(conditionId) || state.conditionId === conditionId) return null;
  return { ...initialMinorAilmentState(), conditionId };
}

/** Today in the pharmacy's time zone, as YYYY-MM-DD. */
export function todayInOntario(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(now);
}

/** Pregnancy is not asked for a child's condition or for a male patient. */
export function asksPregnancy(about: AboutPatient, forChild = false): boolean {
  return !forChild && about.gender !== null && about.gender !== "male";
}

export function aboutComplete(
  about: AboutPatient,
  today = todayInOntario(),
  forChild = false,
  pregnancyRequired = false,
): boolean {
  const age = ageOn(about.dateOfBirth, today);
  if (age === null || about.dateOfBirth > today || age > 120) return false;
  if (about.gender === null) return false;
  if (!asksPregnancy(about, forChild)) return true;
  if (about.pregnant === null || about.breastfeeding === null) return false;
  return pregnancyRequired || about.planningPregnancy !== null;
}

/** Stop ids for a card's total score. */
const scoreStopId = (cardId: string, level: "refer" | "urgent") => `score:${cardId}:${level}`;

/** A card is finished when every question is answered and no stop question is Yes. */
export function cardFinished(
  card: ScreeningCard,
  answers: MinorAilmentState["answers"],
  scores: MinorAilmentState["scores"],
): boolean {
  return card.questions.every((question) =>
    question.choices
      ? scores[question.id] !== undefined
      : question.stop
        ? answers[question.id] === "no"
        : answers[question.id] !== undefined,
  );
}

export function cardScore(card: ScreeningCard, scores: MinorAilmentState["scores"]): number {
  return card.questions.reduce((total, question) => total + (question.choices ? (scores[question.id] ?? 0) : 0), 0);
}

/** Why the request stopped, and what to tell the patient. */
export function stopDetails(
  state: MinorAilmentState,
): { readonly level: StopLevel; readonly kind: "question" | "score" | "age" | "pregnancy"; readonly message?: string } | null {
  if (state.step !== "stopped" || !state.stoppedBy) return null;
  const screening = screeningFor(state.conditionId);
  if (state.stoppedBy === AGE_STOP) return { level: "refer", kind: "age", message: screening?.ageCheck?.message };
  if (state.stoppedBy === PREGNANCY_STOP) {
    return { level: "refer", kind: "pregnancy", message: screening?.pregnancyRequired?.message };
  }
  const score = /^score:(.+):(refer|urgent)$/.exec(state.stoppedBy);
  if (score) {
    const card = screening?.cards.find((item) => item.id === score[1]);
    const level = score[2] as "refer" | "urgent";
    return { level, kind: "score", message: level === "urgent" ? card?.scoreStop?.urgentMessage : card?.scoreStop?.referMessage };
  }
  const question = screeningQuestion(state.conditionId, state.stoppedBy);
  return question?.stop ? { level: question.stop, kind: "question", message: question.stopMessage } : null;
}

/**
 * The card's main button: condition → first question card (or About you),
 * each finished question card → the next, the last → About you, and About
 * you → sent (or stopped, when the patient is too young for this condition).
 */
export function submitMinorAilment(state: MinorAilmentState, today = todayInOntario()): MinorAilmentState | null {
  if (state.submitted || state.conditionId === null) return null;
  const screening = screeningFor(state.conditionId);
  if (state.step === "condition") {
    if (!screening || screening.cards.length === 0) return { ...state, step: "about" };
    return { ...state, step: "screening", cardIndex: 0 };
  }
  if (state.step === "screening" && screening) {
    const cards = visibleCards(screening, state.answers);
    const card = cards[state.cardIndex];
    if (!card || !cardFinished(card, state.answers, state.scores)) return null;
    if (card.scoreStop) {
      const total = cardScore(card, state.scores);
      if (total >= card.scoreStop.urgent) return { ...state, step: "stopped", stoppedBy: scoreStopId(card.id, "urgent") };
      if (total >= card.scoreStop.refer) return { ...state, step: "stopped", stoppedBy: scoreStopId(card.id, "refer") };
    }
    if (state.cardIndex + 1 < cards.length) return { ...state, cardIndex: state.cardIndex + 1 };
    return { ...state, step: "about" };
  }
  if (state.step === "about") {
    if (!aboutComplete(state.about, today, screening?.forChild, Boolean(screening?.pregnancyRequired))) return null;
    const age = ageOn(state.about.dateOfBirth, today) ?? 0;
    const months = ageInMonths(state.about.dateOfBirth, today) ?? 0;
    if (
      (screening?.minAge !== undefined && age < screening.minAge) ||
      (screening?.minAgeMonths !== undefined && months < screening.minAgeMonths) ||
      screening?.ageCheck?.stops(age, state.answers)
    ) {
      return { ...state, step: "stopped", stoppedBy: AGE_STOP };
    }
    if (screening?.pregnancyRequired && state.about.pregnant !== "yes") {
      return { ...state, step: "stopped", stoppedBy: PREGNANCY_STOP };
    }
    if (screening?.pregnancyStop && asksPregnancy(state.about, screening.forChild) && state.about.pregnant === "yes") {
      return { ...state, step: "stopped", stoppedBy: PREGNANCY_STOP };
    }
    return { ...state, step: "sent", submitted: true };
  }
  return null;
}

/** A Yes to any stop question ends the request at once; a branch question just records the answer. */
export function answerMinorAilment(
  state: MinorAilmentState,
  questionId: string,
  answer: "yes" | "no",
): MinorAilmentState | null {
  if (state.step !== "screening") return null;
  const screening = screeningFor(state.conditionId);
  const card = screening ? visibleCards(screening, state.answers)[state.cardIndex] : undefined;
  const question = card?.questions.find((item) => item.id === questionId);
  if (!question || state.answers[questionId] === answer) return null;
  const answers = { ...state.answers, [questionId]: answer };
  if (answer === "yes" && question.stop) return { ...state, answers, step: "stopped", stoppedBy: questionId };
  return { ...state, answers };
}

/** A scored multiple-choice answer on the open card. */
export function scoreMinorAilment(state: MinorAilmentState, questionId: string, value: number): MinorAilmentState | null {
  if (state.step !== "screening") return null;
  const screening = screeningFor(state.conditionId);
  const card = screening ? visibleCards(screening, state.answers)[state.cardIndex] : undefined;
  const question = card?.questions.find((item) => item.id === questionId);
  if (!question?.choices?.some((choice) => choice.value === value) || state.scores[questionId] === value) return null;
  return { ...state, scores: { ...state.scores, [questionId]: value } };
}

export function updateAboutPatient(state: MinorAilmentState, change: Partial<AboutPatient>): MinorAilmentState | null {
  if (state.step !== "about") return null;
  const about = { ...state.about, ...change };
  if (about.gender === "male") {
    about.pregnant = null;
    about.planningPregnancy = null;
    about.breastfeeding = null;
  }
  return { ...state, about };
}

/** "I tapped Yes by mistake" (or a wrong date of birth): back to that question. */
export function undoMinorAilmentStop(state: MinorAilmentState): MinorAilmentState | null {
  if (state.step !== "stopped" || !state.stoppedBy) return null;
  if (state.stoppedBy === AGE_STOP || state.stoppedBy === PREGNANCY_STOP) return { ...state, step: "about", stoppedBy: null };
  // A total score: back to that card to change an answer.
  if (state.stoppedBy.startsWith("score:")) return { ...state, step: "screening", stoppedBy: null };
  const answers = { ...state.answers };
  delete answers[state.stoppedBy];
  return { ...state, answers, step: "screening", stoppedBy: null };
}

/** Back one card; from the first question card back to the condition. */
export function backMinorAilment(state: MinorAilmentState): MinorAilmentState | null {
  const screening = screeningFor(state.conditionId);
  if (state.step === "about") {
    const cards = screening ? visibleCards(screening, state.answers) : [];
    if (cards.length > 0) return { ...state, step: "screening", cardIndex: cards.length - 1 };
    return { ...state, step: "condition" };
  }
  if (state.step !== "screening") return null;
  if (state.cardIndex > 0) return { ...state, cardIndex: state.cardIndex - 1 };
  return { ...state, step: "condition", cardIndex: 0, answers: {}, scores: {} };
}

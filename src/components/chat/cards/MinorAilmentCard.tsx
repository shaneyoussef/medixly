"use client";

import { strings } from "@/lib/i18n/strings";
import {
  aboutComplete,
  asksPregnancy,
  cardFinished,
  GENDER_OPTIONS,
  stopDetails,
  minorAilmentLabel,
  ONTARIO_MINOR_AILMENTS,
  todayInOntario,
  type AboutPatient,
  type MinorAilmentState,
} from "@/lib/chat/minorAilment";
import { screeningFor, visibleCards, type ScreeningCard } from "@/lib/chat/minorAilmentScreening";
import type { ServiceCardEntry } from "@/lib/chat/state";
import { ServiceCardFrame } from "./ServiceCardFrame";
import { fieldClass, primaryClass, secondaryClass, StepTitle } from "./ui";

/**
 * Choose a condition, answer its Yes / No questions one card at a time, then
 * "About you". Any Yes ends the request with where to go instead; all No
 * sends it to the pharmacist, who calls the patient by video.
 */
export function MinorAilmentCard({
  entry,
  onChoose,
  onSubmit,
  onAnswer,
  onUndoStop,
  onBack,
  onAbout,
  onScore,
  onDiscard,
}: {
  entry: ServiceCardEntry;
  onChoose: (conditionId: string) => void;
  onSubmit: () => void;
  onAnswer: (questionId: string, answer: "yes" | "no") => void;
  onUndoStop: () => void;
  onBack: () => void;
  onAbout: (change: Partial<AboutPatient>) => void;
  onScore: (questionId: string, value: number) => void;
  onDiscard: () => void;
}) {
  const ailment = entry.minorAilment;
  if (!ailment) return null;
  const screening = screeningFor(ailment.conditionId);
  const choosing = ailment.step === "condition";
  const sent = ailment.step === "sent";
  const discard = entry.status === "open" && !sent ? onDiscard : undefined;
  const stop = stopDetails(ailment);
  const ageStop = stop?.kind === "age";
  const pregnancyStop = stop?.kind === "pregnancy";
  const aboutStop = ageStop || pregnancyStop;
  const pastQuestions = ailment.step === "about" || sent || aboutStop;
  const allCards = screening ? visibleCards(screening, ailment.answers) : [];
  const cards = !choosing ? allCards.slice(0, pastQuestions ? allCards.length : ailment.cardIndex + 1) : [];
  const condition = ailment.conditionId ? minorAilmentLabel(ailment.conditionId).toLowerCase() : "";

  return (
    <div className="flex flex-col gap-3">
      <ServiceCardFrame
        serviceId="MINOR_AILMENT"
        phase={choosing ? "input" : "review"}
        progress={sent ? "submitted" : choosing ? "open" : "completed"}
        active={choosing}
        showDraftWarning={choosing}
        onDiscard={choosing ? discard : undefined}
      >
        <h4 className="text-sm font-semibold">{strings.minorAilment.title}</h4>
        <p className="mt-1 text-foreground-muted">{strings.minorAilment.body}</p>
        <label className="mt-3 block">
          <span className="mb-1 block text-xs font-medium text-foreground-muted">{strings.minorAilment.condition}</span>
          <select
            data-testid="minor-ailment-condition"
            className={`${fieldClass} disabled:text-foreground`}
            value={ailment.conditionId ?? ""}
            disabled={!choosing}
            onChange={(event) => onChoose(event.target.value)}
          >
            <option value="">{strings.minorAilment.placeholder}</option>
            {ONTARIO_MINOR_AILMENTS.map((condition) => (
              <option key={condition.id} value={condition.id}>
                {condition.label}
              </option>
            ))}
          </select>
        </label>
        {choosing && (
          <button
            type="button"
            data-testid="minor-ailment-submit"
            className={`${primaryClass} mt-3`}
            disabled={ailment.conditionId === null}
            onClick={onSubmit}
          >
            Next
          </button>
        )}
        {choosing && ailment.conditionId === null && (
          <p className="mt-2 text-xs text-foreground-muted">{strings.minorAilment.needCondition}</p>
        )}
      </ServiceCardFrame>

      {cards.map((card, index) => {
        const current = ailment.step === "screening" && index === ailment.cardIndex;
        const stoppedHere =
          ailment.step === "stopped" &&
          (card.questions.some((q) => q.id === ailment.stoppedBy) || (ailment.stoppedBy ?? "").startsWith(`score:${card.id}:`));
        return (
          <QuestionCard
            key={card.id}
            card={card}
            answers={ailment.answers}
            scores={ailment.scores}
            current={current}
            done={!current && !stoppedHere}
            sent={sent}
            onAnswer={onAnswer}
            onScore={onScore}
            onNext={onSubmit}
            onBack={onBack}
            onDiscard={current ? discard : undefined}
          />
        );
      })}

      {pastQuestions && <AboutCard ailment={ailment} forChild={screening?.forChild ?? false} pregnancyRequired={Boolean(screening?.pregnancyRequired)} sent={sent} onAbout={onAbout} onSubmit={onSubmit} onBack={onBack} onDiscard={ailment.step === "about" ? discard : undefined} />}

      {stop && (
        <ServiceCardFrame
          serviceId="MINOR_AILMENT"
          phase="status"
          progress="completed"
          showDraftWarning={false}
          statusLabel={stop.level === "urgent" ? "Get care today" : stop.level === "monitor" ? "Watch for symptoms" : "Doctor referral recommended"}
          testId="minor-ailment-stopped"
          reveal
          onDiscard={discard}
        >
          {stop.level === "urgent" ? (
            <div data-testid="minor-ailment-urgent">
              <StepTitle
                title="This needs medical care today"
                body={
                  stop.message ??
                  "Your answer shows this needs to be seen today. Please go to an emergency department or an urgent care clinic now. A pharmacist can't treat this."
                }
              />
            </div>
          ) : stop.level === "monitor" ? (
            <div data-testid="minor-ailment-monitor">
              <StepTitle title="Treatment isn't needed right now" body={stop.message ?? "Based on your answer, no treatment is needed now."} />
            </div>
          ) : (
            <div data-testid="minor-ailment-refer">
              <StepTitle
                title="Please see your doctor"
                body={
                  stop.message ??
                  (ageStop
                    ? `A pharmacist can treat ${condition} for ${
                        screening?.minAgeMonths !== undefined
                          ? `babies ${screening.minAgeMonths} months and older`
                          : `people aged ${screening?.minAge ?? ""} and older`
                      }. Please book a visit with your doctor or nurse practitioner.`
                    : pregnancyStop
                      ? `During pregnancy, ${condition} needs to be treated by your doctor, nurse practitioner or midwife. Please book a visit with them.`
                      : `Based on your answer, this is outside what a pharmacist can treat for ${condition}. Please book a visit with your doctor or nurse practitioner.`)
                }
              />
              <p className="mt-2 text-[13px] text-foreground-muted">No family doctor? You can call Health811 (dial 811) for advice on where to go.</p>
            </div>
          )}
          <p className="mt-3 text-[12px] text-foreground-muted">Nothing was sent to the pharmacy.</p>
          <button type="button" className={`${secondaryClass} mt-3`} data-testid="minor-ailment-undo" onClick={onUndoStop}>
            {ageStop ? "I entered the wrong date of birth" : aboutStop ? "Change my answers" : stop.kind === "score" ? "Change my answers" : "I answered Yes by mistake"}
          </button>
        </ServiceCardFrame>
      )}

      {sent && (
        <ServiceCardFrame serviceId="MINOR_AILMENT" phase="status" progress="submitted" showDraftWarning={false} testId="minor-ailment-sent" reveal>
          {entry.submission.state === "sent" ? (
            <StepTitle
              title="Sent to your pharmacist"
              body="They will review your answers and call you by video here in the chat. Keep Medixly open; nothing is recorded."
            />
          ) : entry.submission.state === "failed" ? (
            <StepTitle title="Not sent yet" body="Your answers are ready but did not reach the pharmacy. Try again below." />
          ) : (
            <StepTitle title="Sending to your pharmacist…" body="Your answers are on their way." />
          )}
        </ServiceCardFrame>
      )}
    </div>
  );
}

function QuestionCard({
  card,
  answers,
  scores,
  current,
  done,
  sent,
  onAnswer,
  onScore,
  onNext,
  onBack,
  onDiscard,
}: {
  card: ScreeningCard;
  answers: Readonly<Record<string, "yes" | "no">>;
  scores: Readonly<Record<string, number>>;
  current: boolean;
  done: boolean;
  sent: boolean;
  onAnswer: (questionId: string, answer: "yes" | "no") => void;
  onScore: (questionId: string, value: number) => void;
  onNext: () => void;
  onBack: () => void;
  onDiscard?: () => void;
}) {
  const finished = cardFinished(card, answers, scores);
  return (
    <ServiceCardFrame
      serviceId="MINOR_AILMENT"
      phase={current ? "input" : "review"}
      progress={sent ? "submitted" : done ? "completed" : "open"}
      active={current}
      showDraftWarning={current}
      testId={`screening-${card.id}`}
      onDiscard={onDiscard}
    >
      <StepTitle title={card.title} body={card.body} />
      <ol className="mt-3 flex flex-col gap-4">
        {card.questions.map((question) => (
          <li key={question.id} data-testid={`question-${question.id}`}>
            <p className="text-[15px] font-semibold leading-5">{question.text}</p>
            {question.items && (
              <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-[14px] leading-5 text-foreground-soft">
                {question.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
            {question.choices ? (
              <div role="radiogroup" aria-label={question.text} className="mt-2 flex flex-col gap-2">
                {question.choices.map((choice) => (
                  <button
                    key={choice.label}
                    type="button"
                    role="radio"
                    aria-checked={scores[question.id] === choice.value}
                    data-testid={`choice-${question.id}-${choice.value}`}
                    disabled={!current}
                    onClick={() => onScore(question.id, choice.value)}
                    className={
                      scores[question.id] === choice.value
                        ? "inline-flex min-h-10 items-center rounded-full bg-brand px-4 text-left text-[15px] font-semibold text-brand-contrast"
                        : "inline-flex min-h-10 items-center rounded-full border border-line px-4 text-left text-[15px] font-semibold disabled:text-foreground-muted"
                    }
                  >
                    {choice.label}
                  </button>
                ))}
              </div>
            ) : (
              <YesNo
                label={question.text}
                value={answers[question.id] ?? null}
                disabled={!current}
                testId={`answer-${question.id}`}
                onChange={(answer) => onAnswer(question.id, answer)}
              />
            )}
          </li>
        ))}
      </ol>
      {current && (
        <div className="mt-3 flex gap-2">
          <button type="button" className={secondaryClass} onClick={onBack}>
            Back
          </button>
          <button type="button" data-testid={`screening-next-${card.id}`} className={primaryClass} disabled={!finished} onClick={onNext}>
            Next
          </button>
        </div>
      )}
    </ServiceCardFrame>
  );
}

function AboutCard({
  ailment,
  forChild,
  pregnancyRequired,
  sent,
  onAbout,
  onSubmit,
  onBack,
  onDiscard,
}: {
  ailment: MinorAilmentState;
  forChild: boolean;
  pregnancyRequired: boolean;
  sent: boolean;
  onAbout: (change: Partial<AboutPatient>) => void;
  onSubmit: () => void;
  onBack: () => void;
  onDiscard?: () => void;
}) {
  const editing = ailment.step === "about";
  const about = ailment.about;
  const today = todayInOntario();
  return (
    <ServiceCardFrame
      serviceId="MINOR_AILMENT"
      phase={editing ? "input" : "review"}
      progress={sent ? "submitted" : editing ? "open" : "completed"}
      active={editing}
      showDraftWarning={editing}
      testId="minor-ailment-about"
      onDiscard={onDiscard}
    >
      <StepTitle
        title={forChild ? "About your child" : "About you"}
        body={forChild ? "Your pharmacist needs these to choose a safe treatment for your child." : "Your pharmacist needs these to choose a safe treatment."}
      />
      <div className="mt-3 flex flex-col gap-3">
        <label className="text-[13px] font-semibold">
          {forChild ? "Child's date of birth" : "Date of birth"}
          <input
            type="date"
            data-testid="about-dob"
            max={today}
            min="1900-01-01"
            value={about.dateOfBirth}
            disabled={!editing}
            onChange={(event) => onAbout({ dateOfBirth: event.target.value })}
            className={`${fieldClass} mt-1`}
          />
        </label>
        <label className="text-[13px] font-semibold">
          Gender
          <select
            data-testid="about-gender"
            value={about.gender ?? ""}
            disabled={!editing}
            onChange={(event) => onAbout({ gender: (event.target.value || null) as AboutPatient["gender"] })}
            className={`${fieldClass} mt-1`}
          >
            <option value="">Choose</option>
            {GENDER_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        {asksPregnancy(about, forChild) && (
          <>
            <div>
              <p className="text-[15px] font-semibold leading-5">
                {pregnancyRequired ? "Has your pregnancy been confirmed by a home test or a clinic test?" : "Are you pregnant, or could you be pregnant?"}
              </p>
              <YesNo
                label={pregnancyRequired ? "Pregnancy confirmed by a test" : "Pregnant, or could be pregnant"}
                value={about.pregnant}
                disabled={!editing}
                testId="about-pregnant"
                onChange={(answer) => onAbout({ pregnant: answer })}
              />
            </div>
            {!pregnancyRequired && (
            <div>
              <p className="text-[15px] font-semibold leading-5">Are you planning to become pregnant?</p>
              <YesNo
                label="Planning to become pregnant"
                value={about.planningPregnancy}
                disabled={!editing}
                testId="about-planning"
                onChange={(answer) => onAbout({ planningPregnancy: answer })}
              />
            </div>
            )}
            <div>
              <p className="text-[15px] font-semibold leading-5">Are you breast/chestfeeding?</p>
              <YesNo
                label="Breast/chestfeeding"
                value={about.breastfeeding}
                disabled={!editing}
                testId="about-breastfeeding"
                onChange={(answer) => onAbout({ breastfeeding: answer })}
              />
            </div>
          </>
        )}
      </div>
      {editing && (
        <div className="mt-3 flex gap-2">
          <button type="button" className={secondaryClass} onClick={onBack}>
            Back
          </button>
          <button
            type="button"
            data-testid="minor-ailment-send"
            className={primaryClass}
            disabled={!aboutComplete(about, today, forChild, pregnancyRequired)}
            onClick={onSubmit}
          >
            Send to pharmacist
          </button>
        </div>
      )}
    </ServiceCardFrame>
  );
}

function YesNo({
  label,
  value,
  disabled,
  testId,
  onChange,
}: {
  label: string;
  value: "yes" | "no" | null;
  disabled: boolean;
  testId: string;
  onChange: (answer: "yes" | "no") => void;
}) {
  return (
    <div role="group" aria-label={label} className="mt-2 grid grid-cols-2 gap-2">
      {(["yes", "no"] as const).map((option) => (
        <button
          key={option}
          type="button"
          data-testid={`${testId}-${option}`}
          aria-pressed={value === option}
          disabled={disabled}
          onClick={() => onChange(option)}
          className={
            value === option
              ? "inline-flex h-10 items-center justify-center rounded-full bg-brand text-[15px] font-semibold text-brand-contrast"
              : "inline-flex h-10 items-center justify-center rounded-full border border-line text-[15px] font-semibold disabled:text-foreground-muted"
          }
        >
          {option === "yes" ? "Yes" : "No"}
        </button>
      ))}
    </div>
  );
}

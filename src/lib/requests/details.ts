import type { ServiceCardEntry } from "@/lib/chat/state";
import type { RefillDelivery, RefillFulfillment } from "@/lib/chat/refill";
import { asksPregnancy, cardScore, GENDER_OPTIONS, minorAilmentLabel, todayInOntario } from "@/lib/chat/minorAilment";
import { ageOn, screeningFor, visibleCards } from "@/lib/chat/minorAilmentScreening";
import { getService, isServiceId, type ServiceId } from "@/lib/services/registry";

/**
 * What a patient asked for, as the pharmacist will read it: labelled rows in
 * titled sections. This is the plaintext inside the sealed envelope, so the
 * dashboard can show any service without knowing its card.
 */
export interface RequestDetails {
  readonly v: 1;
  readonly service: ServiceId;
  readonly title: string;
  readonly sections: readonly RequestSection[];
}

export interface RequestSection {
  readonly title: string;
  readonly rows: readonly RequestRow[];
}

export interface RequestRow {
  readonly label: string;
  readonly value: string;
}

export function buildRequestDetails(entry: ServiceCardEntry): RequestDetails {
  const sections: RequestSection[] = [];

  if (entry.refill) {
    sections.push({
      title: "Medications",
      rows: entry.refill.prescriptions.map((item) => ({
        label: item.kind === "number" ? "Prescription number" : "Medication",
        value: item.value,
      })),
    });
    sections.push(fulfillmentSection(entry.refill.fulfillment, entry.refill.delivery));
  }

  if (entry.transfer) {
    const transfer = entry.transfer;
    sections.push({
      title: "What to transfer",
      rows:
        transfer.source === "profile"
          ? [{ label: "Scope", value: "Full profile from the other pharmacy" }]
          : transfer.items.map((item) => ({
              label: transfer.source === "number" ? "Prescription number" : "Medication",
              value: item.value,
            })),
    });
    sections.push({
      title: "From pharmacy",
      rows: [
        { label: "Name", value: transfer.pharmacy.name },
        { label: "Phone", value: transfer.pharmacy.phone },
        { label: "Address", value: transfer.pharmacy.address },
      ].filter((row) => row.value.trim().length > 0),
    });
    sections.push(fulfillmentSection(transfer.fulfillment, transfer.delivery));
  }

  if (entry.prescription) {
    const prescription = entry.prescription;
    sections.push({
      title: "Prescription",
      rows: [
        {
          label: "Type",
          value: prescription.kind === "renewal" ? "Renewal" : prescription.kind === "new" ? "New medication" : "Not given",
        },
        {
          label: "Photo",
          value: prescription.photo
            ? `${prescription.photo.name} — the image itself is not uploaded yet; ask the patient to bring it or send it another way`
            : "No photo",
        },
      ],
    });
    sections.push(fulfillmentSection(prescription.fulfillment, prescription.delivery));
  }

  if (entry.minorAilment?.conditionId) {
    const ailment = entry.minorAilment;
    const conditionId = ailment.conditionId!;
    sections.push({
      title: "Minor ailment",
      rows: [
        { label: "Condition", value: minorAilmentLabel(conditionId) },
        { label: "Next step", value: "The patient asked to speak with you by video before treatment." },
      ],
    });
    const screening = screeningFor(conditionId);
    if (screening) {
      sections.push({
        title: "Safety questions",
        rows: [
          ...visibleCards(screening, ailment.answers).flatMap((card) => [
            ...card.questions.map((question) => ({
              label: question.items ? `${question.text} ${question.items.join("; ")}` : question.text,
              value: question.choices
                ? (question.choices.find((choice) => choice.value === ailment.scores[question.id])?.label ?? "Not answered")
                : answerLabel(ailment.answers[question.id]),
            })),
            ...(card.scoreStop ? [{ label: `${card.title} total score`, value: String(cardScore(card, ailment.scores)) }] : []),
          ]),
          { label: "Criteria", value: screening.source },
        ],
      });
    }
    const about = ailment.about;
    const age = ageOn(about.dateOfBirth, todayInOntario());
    const forChild = screening?.forChild ?? false;
    sections.push({
      title: forChild ? "About the child (answered by a parent)" : "About the patient",
      rows: [
        { label: "Date of birth", value: about.dateOfBirth ? `${about.dateOfBirth}${age !== null ? ` (${age} years)` : ""}` : "Not given" },
        { label: "Gender", value: GENDER_OPTIONS.find((option) => option.id === about.gender)?.label ?? "Not given" },
        ...(!asksPregnancy(about, forChild)
          ? []
          : [
              {
                label: screening?.pregnancyRequired ? "Pregnancy confirmed by a test" : "Pregnant, or could be pregnant",
                value: answerLabel(about.pregnant ?? undefined),
              },
              ...(screening?.pregnancyRequired
                ? []
                : [{ label: "Planning to become pregnant", value: answerLabel(about.planningPregnancy ?? undefined) }]),
              { label: "Breast/chestfeeding", value: answerLabel(about.breastfeeding ?? undefined) },
            ]),
      ],
    });
  }

  const note = entry.openingNote.trim();
  if (note.length > 0) {
    sections.unshift({ title: "Patient's note", rows: [{ label: "Note", value: note }] });
  }

  return {
    v: 1,
    service: entry.serviceId,
    title: getService(entry.serviceId).label,
    sections: sections.filter((section) => section.rows.length > 0),
  };
}

function fulfillmentSection(fulfillment: RefillFulfillment | null, delivery: RefillDelivery): RequestSection {
  if (fulfillment !== "delivery") {
    return { title: "Pickup or delivery", rows: [{ label: "Method", value: "Pick up at the pharmacy" }] };
  }
  return {
    title: "Pickup or delivery",
    rows: [
      { label: "Method", value: "Delivery" },
      { label: "Phone", value: delivery.phone },
      { label: "Address", value: delivery.address },
      { label: "Notes", value: delivery.notes },
    ].filter((row) => row.value.trim().length > 0),
  };
}

/** Reads opened details defensively: the envelope's plaintext is untrusted input. */
export function parseRequestDetails(plaintext: string): RequestDetails | null {
  try {
    const value = JSON.parse(plaintext) as Partial<RequestDetails>;
    if (value?.v !== 1 || typeof value.service !== "string" || !isServiceId(value.service)) return null;
    if (!Array.isArray(value.sections)) return null;
    const sections = value.sections
      .filter((section): section is RequestSection => typeof section?.title === "string" && Array.isArray(section.rows))
      .map((section) => ({
        title: String(section.title).slice(0, 80),
        rows: section.rows
          .filter((row) => typeof row?.label === "string" && typeof row?.value === "string")
          // Labels carry whole screening questions with their "any of these" lists.
          .map((row) => ({ label: row.label.slice(0, 1000), value: row.value.slice(0, 1000) })),
      }));
    return { v: 1, service: value.service, title: getService(value.service).label, sections };
  } catch {
    return null;
  }
}

function answerLabel(answer: "yes" | "no" | undefined): string {
  return answer === "no" ? "No" : answer === "yes" ? "Yes" : "Not answered";
}

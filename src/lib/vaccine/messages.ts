import { VACCINE_PHARMACY } from "./catalog";
import { displayDate } from "./time";
import type { PatientDetails, VaccineRecord } from "./types";

export interface Letter {
  readonly subject: string;
  readonly body: string;
}

function signOff(): string {
  const address = VACCINE_PHARMACY.address ? `\n${VACCINE_PHARMACY.address}` : "";
  return `${VACCINE_PHARMACY.name}${address}\n${VACCINE_PHARMACY.phone}`;
}

function hoursBlock(hoursLabel: string): string {
  return hoursLabel
    .split(" | ")
    .map((part) => `• ${part}`)
    .join("\n");
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return email;
  return `${local.slice(0, 1)}***@${domain}`;
}

export function joinedPoolLetter(
  patient: PatientDetails,
  vaccine: VaccineRecord,
  poolCount: number,
): Letter {
  const remaining = Math.max(vaccine.dosesPerVial - poolCount, 0);
  return {
    subject: `You've joined the ${vaccine.name} pool`,
    body: `Hi ${patient.name},

You've joined the ${vaccine.name} pool.

WHAT HAPPENS NEXT:
• Current pool: ${poolCount}/${vaccine.dosesPerVial} patients
• When ${remaining} more patient${remaining === 1 ? "" : "s"} join${remaining === 1 ? "s" : ""}, the pool fills
• You'll receive a message with a proposed clinic day
• You'll have 24 hours to respond

${signOff()}`,
  };
}

export function proposalLetter(
  patient: PatientDetails,
  vaccine: VaccineRecord,
  isoDate: string,
  hoursLabel: string,
): Letter {
  return {
    subject: `Your ${vaccine.name} — confirm your date`,
    body: `Hi ${patient.name},

The vaccine pool is full. This is the proposed clinic day.

PROPOSED DATE: ${displayDate(isoDate)}
CLINIC HOURS:
${hoursBlock(hoursLabel)}

Walk in during clinic hours. There is no separate appointment time.

Please respond within 24 hours: confirm this date, move to the next vial, or decline.
If there is no response within 24 hours, the spot is offered to the next person.

${signOff()}`,
  };
}

export function confirmedLetter(
  patient: PatientDetails,
  vaccine: VaccineRecord,
  isoDate: string,
  hoursLabel: string,
): Letter {
  return {
    subject: `Your ${vaccine.name} is confirmed`,
    body: `Hi ${patient.name},

Your vaccination is confirmed.

VACCINE: ${vaccine.name}
DATE: ${displayDate(isoDate)}
WALK IN:
${hoursBlock(hoursLabel)}
LOCATION: ${VACCINE_PHARMACY.name}

Bring photo identification.

${signOff()}`,
  };
}

export function changedLetter(patient: PatientDetails, vaccine: VaccineRecord, poolCount: number): Letter {
  return {
    subject: `You've been moved to the next ${vaccine.name} date`,
    body: `Hi ${patient.name},

You've been moved to the next ${vaccine.name} pool, as you asked.

You'll get another message when that pool fills.

Current pool status: ${poolCount}/${vaccine.dosesPerVial}

${signOff()}`,
  };
}

export function declinedLetter(patient: PatientDetails, vaccine: VaccineRecord): Letter {
  return {
    subject: "Vaccine booking cancelled",
    body: `Hi ${patient.name},

Your ${vaccine.name} booking has been cancelled as requested.

You can book again from the vaccine page.

${signOff()}`,
  };
}

export function timeoutLetter(patient: PatientDetails, vaccine: VaccineRecord): Letter {
  return {
    subject: "Your vaccine spot has been reassigned",
    body: `Hi ${patient.name},

There was no response to the ${vaccine.name} date within 24 hours.

Your spot has been offered to the next person. You can join the pool again from the vaccine page.

${signOff()}`,
  };
}

export function directBookedLetter(
  patient: PatientDetails,
  vaccine: VaccineRecord,
  isoDate: string,
  hoursLabel: string,
  confirmationCode: string,
): Letter {
  return {
    subject: `Your ${vaccine.name} is booked`,
    body: `Hi ${patient.name},

Your vaccination is confirmed.

VACCINE: ${vaccine.name}
CONFIRMATION: ${confirmationCode}
DATE: ${displayDate(isoDate)}
WALK IN:
${hoursBlock(hoursLabel)}
LOCATION: ${VACCINE_PHARMACY.name}

Walk in during clinic hours. A missed visit does not need a cancellation.

Bring photo identification.

${signOff()}`,
  };
}

export function waitlistJoinedLetter(patient: { name: string }, vaccine: VaccineRecord): Letter {
  return {
    subject: `You're on the waitlist — ${vaccine.name}`,
    body: `Hi ${patient.name},

You're on the waitlist for ${vaccine.name}.

WHAT HAPPENS NEXT:
• When doses are available, you'll get a message
• Booking is first come, first served
• You can remove yourself with the link in that message

${signOff()}`,
  };
}

export function waitlistAvailableLetter(patient: { name: string }, vaccine: VaccineRecord): Letter {
  return {
    subject: `${vaccine.name} is available — book now`,
    body: `Hi ${patient.name},

${vaccine.name} can be booked again.

Spots are first come, first served. Open the vaccine page to book.

${signOff()}`,
  };
}

/** Clinic days as an iCalendar feed (RFC 5545) for the pharmacy's calendar. */

export interface CalendarFeed {
  readonly pharmacy: string | null;
  readonly days: readonly {
    readonly date: string;
    readonly opens: string | null;
    readonly closes: string | null;
    readonly hours: string | null;
    readonly people: readonly { name: string; phone: string; vaccine: string }[];
  }[];
}

function stamp(iso: string | Date): string {
  return new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function escapeText(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Lines longer than 75 octets continue on the next line after a space. */
function fold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const parts: string[] = [];
  let current = "";
  for (const char of line) {
    if (new TextEncoder().encode(current + char).length > (parts.length === 0 ? 75 : 74)) {
      parts.push(current);
      current = char;
    } else {
      current += char;
    }
  }
  parts.push(current);
  return parts.join("\r\n ");
}

export function clinicDaysToIcs(feed: CalendarFeed, now: Date): string {
  const pharmacy = feed.pharmacy ?? "Pharmacy";
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Medixly//Vaccine clinic//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(`${pharmacy} vaccine clinic`)}`,
    "X-PUBLISHED-TTL:PT1H",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
  ];
  for (const day of feed.days) {
    const counts = new Map<string, number>();
    for (const person of day.people) counts.set(person.vaccine, (counts.get(person.vaccine) ?? 0) + 1);
    const summary = `Vaccine clinic: ${day.people.length} ${day.people.length === 1 ? "patient" : "patients"}`;
    const header = [day.hours ? `Hours: ${day.hours}` : null, ...[...counts].map(([vaccine, count]) => `${vaccine}: ${count}`)];
    const people = day.people.map((person) => `${person.name} · ${person.phone} · ${person.vaccine}`);
    const description = [...header.filter((line): line is string => line !== null), "", ...people].join("\n");
    lines.push("BEGIN:VEVENT", `UID:vaccine-clinic-${day.date}@medixly`, `DTSTAMP:${stamp(now)}`);
    if (day.opens && day.closes) {
      lines.push(`DTSTART:${stamp(day.opens)}`, `DTEND:${stamp(day.closes)}`);
    } else {
      const compact = day.date.replace(/-/g, "");
      lines.push(`DTSTART;VALUE=DATE:${compact}`);
    }
    lines.push(`SUMMARY:${escapeText(summary)}`, `DESCRIPTION:${escapeText(description)}`, "TRANSP:OPAQUE", "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

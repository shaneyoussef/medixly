"use client";

import { useEffect, useState, useTransition } from "react";
import { isShortVial, timeLabel, WEEKDAY_LABELS, type BoardDay, type BoardVaccine, type BoardVial, type VaccineBoard } from "@/lib/vaccine/board";
import { clinicDayLabel, timeLeftLabel } from "@/lib/vaccine/chat";
import {
  decideVial,
  loadVaccineBoard,
  makeCalendarLink,
  recordAttendance,
  saveClinicHours,
  saveVaccineStock,
  turnOffCalendarLink,
  type BoardResult,
} from "@/lib/vaccine/staffActions";

const tabs = [
  ["clinic", "Clinic days"],
  ["pools", "Pools"],
  ["stock", "Stock"],
  ["hours", "Hours"],
  ["waitlist", "Waitlist"],
  ["links", "Calendar & email"],
] as const;
type Tab = (typeof tabs)[number][0];

const primary =
  "press inline-flex h-9 items-center justify-center rounded-full bg-brand px-4 text-sm font-semibold text-brand-contrast disabled:opacity-60";
const secondary =
  "press inline-flex h-9 items-center justify-center rounded-full border border-line px-4 text-sm font-semibold hover:border-line-strong disabled:opacity-60";
const field = "h-9 rounded-[12px] border border-line bg-background px-2.5 text-sm outline-none focus:border-brand";

export function StaffVaccineBoard({ initial }: { initial: VaccineBoard }) {
  const [board, setBoard] = useState(initial);
  const [tab, setTab] = useState<Tab>("clinic");
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [now, setNow] = useState(() => Date.now());

  // Replies arrive and time runs out: keep the board current.
  useEffect(() => {
    if (board.demo) return;
    const timer = window.setInterval(() => {
      setNow(Date.now());
      void loadVaccineBoard().then((next) => {
        if (!("error" in next)) setBoard(next);
      });
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [board.demo]);

  const run = (action: () => Promise<BoardResult>, onLink?: (link: string) => void) =>
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setError(null);
      setBoard(result.board);
      if (result.link && onLink) onLink(result.link);
    });

  const short = board.vials.filter(isShortVial);

  return (
    <div className="flex flex-col gap-4" data-testid="vaccine-board">
      <div>
        <h1 className="display text-[32px] leading-[34px]">Vaccines</h1>
        <p className="mt-1 text-sm text-foreground-muted">Pools, clinic days and stock. Patients book in the chat.</p>
      </div>
      {board.demo && (
        <p data-testid="vaccine-board-demo" className="card rounded-[18px] px-4 py-3 text-sm text-foreground-muted">
          Demo pharmacy: stock and hours are shown, nobody is booked, and changes are not saved.
        </p>
      )}
      {short.length > 0 && (
        <p role="status" className="rounded-[18px] bg-warning-soft px-4 py-3 text-sm text-warning">
          {short.length === 1 ? "One vial needs" : `${short.length} vials need`} your decision in Clinic days.
        </p>
      )}

      <div className="staff-nav flex gap-1.5 overflow-x-auto rounded-full p-1" role="tablist" aria-label="Vaccine sections">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            data-testid={`vaccine-tab-${id}`}
            onClick={() => setTab(id)}
            className={
              tab === id
                ? "shrink-0 rounded-full bg-brand px-3.5 py-1.5 text-sm font-semibold text-brand-contrast"
                : "shrink-0 rounded-full px-3.5 py-1.5 text-sm font-semibold text-foreground-soft"
            }
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      {tab === "clinic" && (
        <ClinicDays
          board={board}
          now={now}
          pending={pending}
          onDecide={(vial, choice) => run(() => decideVial(vial.id, choice))}
          onAttendance={(kind, id, value) => run(() => recordAttendance(kind, id, value))}
        />
      )}
      {tab === "pools" && <Pools vaccines={board.vaccines.filter((v) => v.model === "pool")} />}
      {tab === "stock" && (
        <div className="flex flex-col gap-3">
          {board.vaccines.map((vaccine) => (
            <StockCard key={vaccine.code} vaccine={vaccine} pending={pending} onSave={(input) => run(() => saveVaccineStock(input))} />
          ))}
        </div>
      )}
      {tab === "hours" && <Hours schedule={board.schedule} pending={pending} onSave={(days) => run(() => saveClinicHours(days))} />}
      {tab === "waitlist" && <Waitlist board={board} />}
      {tab === "links" && (
        <Links
          board={board}
          link={link}
          pending={pending}
          onMake={() => run(() => makeCalendarLink(), setLink)}
          onOff={() => {
            setLink(null);
            run(() => turnOffCalendarLink());
          }}
        />
      )}
    </div>
  );
}

function ClinicDays({
  board,
  now,
  pending,
  onDecide,
  onAttendance,
}: {
  board: VaccineBoard;
  now: number;
  pending: boolean;
  onDecide: (vial: BoardVial, choice: "go" | "move") => void;
  onAttendance: (kind: "pool" | "booking", id: string, value: "given" | "no-show") => void;
}) {
  const dates = [...new Set([...board.vials.map((v) => v.clinicDate), ...board.bookings.map((b) => b.clinicDate)])].sort();
  if (dates.length === 0) {
    return <p className="card rounded-[22px] px-4 py-4 text-sm text-foreground-muted">No clinic days have patients yet.</p>;
  }
  return (
    <div className="flex flex-col gap-4">
      {dates.map((date) => {
        const onDay = date <= board.today;
        const bookings = board.bookings.filter((b) => b.clinicDate === date);
        return (
          <section key={date} className="card rounded-[22px] px-4 py-4" data-testid={`clinic-day-${date}`}>
            <h2 className="text-sm font-semibold">
              {clinicDayLabel(date)}
              {date === board.today ? " · Today" : ""}
            </h2>
            {board.vials
              .filter((v) => v.clinicDate === date)
              .map((vial) => (
                <div key={vial.id} className="mt-3 rounded-[16px] border border-line px-3 py-3" data-testid="vaccine-vial">
                  <p className="text-sm font-semibold">
                    {vial.vaccine} · vial {vial.vialNumber}
                  </p>
                  <p className="text-xs text-foreground-muted">
                    {vial.confirmed}/{vial.capacity} confirmed
                    {vial.pending > 0 ? ` · ${vial.pending} waiting to reply` : ""}
                    {vial.hours ? ` · ${vial.hours}` : ""}
                    {vial.decision === "go" ? " · Going ahead" : ""}
                  </p>
                  {isShortVial(vial) && (
                    <div className="mt-2 rounded-[12px] bg-warning-soft px-3 py-2" data-testid="short-vial">
                      <p className="text-sm text-warning">
                        Only {vial.confirmed} of {vial.capacity} doses are confirmed and nobody is left in the pool. If you
                        do nothing, the vial opens as planned.
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button type="button" className={primary} disabled={pending} data-testid="vial-go" onClick={() => onDecide(vial, "go")}>
                          Go ahead
                        </button>
                        <button type="button" className={secondary} disabled={pending} data-testid="vial-move" onClick={() => onDecide(vial, "move")}>
                          Move to next clinic day
                        </button>
                      </div>
                    </div>
                  )}
                  <ul className="mt-2 flex flex-col divide-y divide-line">
                    {vial.people.map((person) => (
                      <li key={person.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                        <span>
                          <span className="font-medium">{person.name}</span>
                          <span className="block text-xs text-foreground-muted">
                            {person.phone} ·{" "}
                            {person.status === "confirmed"
                              ? "Confirmed"
                              : `Waiting to reply${person.respondBy ? ` · ${timeLeftLabel(person.respondBy, now) ?? "time is up"}` : ""}`}
                          </span>
                        </span>
                        {onDay && person.status === "confirmed" && (
                          <Attendance value={person.attendance} pending={pending} onChoose={(value) => onAttendance("pool", person.id, value)} />
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            {bookings.length > 0 && (
              <ul className="mt-3 flex flex-col divide-y divide-line rounded-[16px] border border-line px-3">
                {bookings.map((booking) => (
                  <li key={booking.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm" data-testid="vaccine-booking">
                    <span>
                      <span className="font-medium">{booking.name}</span>
                      <span className="block text-xs text-foreground-muted">
                        {booking.vaccine} · {booking.phone} · {booking.confirmation}
                      </span>
                    </span>
                    {onDay && (
                      <Attendance value={booking.attendance} pending={pending} onChoose={(value) => onAttendance("booking", booking.id, value)} />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

function Attendance({
  value,
  pending,
  onChoose,
}: {
  value: "given" | "no-show" | null;
  pending: boolean;
  onChoose: (value: "given" | "no-show") => void;
}) {
  return (
    <span className="flex gap-1.5" role="group" aria-label="Attendance">
      {(["given", "no-show"] as const).map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          disabled={pending}
          onClick={() => onChoose(option)}
          className={
            value === option
              ? "rounded-full bg-brand px-3 py-1 text-xs font-semibold text-brand-contrast"
              : "rounded-full border border-line px-3 py-1 text-xs font-semibold"
          }
        >
          {option === "given" ? "Given" : "No-show"}
        </button>
      ))}
    </span>
  );
}

function Pools({ vaccines }: { vaccines: readonly BoardVaccine[] }) {
  return (
    <div className="flex flex-col gap-3">
      {vaccines.map((vaccine) => (
        <section key={vaccine.code} className="card rounded-[22px] px-4 py-4" data-testid={`vaccine-pool-${vaccine.code}`}>
          <h2 className="text-sm font-semibold">
            {vaccine.name} · {vaccine.poolCount}/{vaccine.dosesPerVial}
          </h2>
          <p className="text-xs text-foreground-muted">
            {vaccine.vialCount - vaccine.usedVials} vials left.{" "}
            {vaccine.poolCount >= vaccine.dosesPerVial
              ? "A vial opens with the next clinic day."
              : "The pool is offered the next clinic day 24 hours before it opens, full or not."}
          </p>
          {vaccine.pool.length === 0 ? (
            <p className="mt-2 text-sm text-foreground-muted">Nobody is waiting.</p>
          ) : (
            <ol className="mt-2 flex list-decimal flex-col gap-1 pl-5 text-sm">
              {vaccine.pool.map((person) => (
                <li key={person.id}>
                  {person.name} <span className="text-xs text-foreground-muted">· {person.phone}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      ))}
    </div>
  );
}

function StockCard({
  vaccine,
  pending,
  onSave,
}: {
  vaccine: BoardVaccine;
  pending: boolean;
  onSave: (input: { code: string; available: boolean; vialCount: number; totalDoses: number; dosesPerClinicDay: number }) => void;
}) {
  const [available, setAvailable] = useState(vaccine.available);
  const [vials, setVials] = useState(vaccine.vialCount);
  const [doses, setDoses] = useState(vaccine.totalDoses);
  const [perDay, setPerDay] = useState(vaccine.dosesPerClinicDay);
  return (
    <form
      className="card rounded-[22px] px-4 py-4"
      data-testid={`vaccine-stock-${vaccine.code}`}
      onSubmit={(event) => {
        event.preventDefault();
        onSave({ code: vaccine.code, available, vialCount: vials, totalDoses: doses, dosesPerClinicDay: perDay });
      }}
    >
      <h2 className="text-sm font-semibold">{vaccine.name}</h2>
      <p className="text-xs text-foreground-muted">
        {vaccine.model === "pool"
          ? `${vaccine.dosesPerVial} doses per vial · ${vaccine.usedVials} opened · ${vaccine.vialCount - vaccine.usedVials} left`
          : `${vaccine.usedDoses} booked · ${vaccine.totalDoses - vaccine.usedDoses} left`}
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-3 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={available} onChange={(event) => setAvailable(event.target.checked)} className="size-4" />
          Available
        </label>
        {vaccine.model === "pool" ? (
          <label>
            <span className="block text-xs text-foreground-muted">Vials in stock</span>
            <input type="number" min={0} value={vials} onChange={(e) => setVials(Number(e.target.value))} className={`${field} w-24`} />
          </label>
        ) : (
          <>
            <label>
              <span className="block text-xs text-foreground-muted">Total doses</span>
              <input type="number" min={0} value={doses} onChange={(e) => setDoses(Number(e.target.value))} className={`${field} w-24`} />
            </label>
            <label>
              <span className="block text-xs text-foreground-muted">Per clinic day</span>
              <input type="number" min={0} value={perDay} onChange={(e) => setPerDay(Number(e.target.value))} className={`${field} w-24`} />
            </label>
          </>
        )}
        <button type="submit" className={primary} disabled={pending}>
          Save
        </button>
      </div>
    </form>
  );
}

function Hours({ schedule, pending, onSave }: { schedule: readonly BoardDay[]; pending: boolean; onSave: (days: BoardDay[]) => void }) {
  const [days, setDays] = useState<BoardDay[]>(() =>
    WEEKDAY_LABELS.map((_, index) => schedule.find((d) => d.weekday === index + 1) ?? { weekday: index + 1, enabled: false, sessions: [] }),
  );
  const update = (index: number, next: BoardDay) => setDays(days.map((day, i) => (i === index ? next : day)));
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(days);
      }}
    >
      {days.map((day, index) => (
        <fieldset key={day.weekday} className="card rounded-[22px] px-4 py-3">
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input
              type="checkbox"
              className="size-4"
              checked={day.enabled}
              onChange={(event) =>
                update(index, {
                  ...day,
                  enabled: event.target.checked,
                  sessions: event.target.checked && day.sessions.length === 0 ? [{ starts: "11:00", ends: "13:00" }] : day.sessions,
                })
              }
            />
            {WEEKDAY_LABELS[index]}
            {day.enabled && (
              <span className="font-normal text-foreground-muted">
                · {day.sessions.map((s) => `${timeLabel(s.starts)} – ${timeLabel(s.ends)}`).join(", ")}
              </span>
            )}
          </label>
          {day.enabled && (
            <div className="mt-2 flex flex-col gap-2">
              {day.sessions.map((session, sessionIndex) => (
                <div key={sessionIndex} className="flex flex-wrap items-center gap-2 text-sm">
                  <input
                    type="time"
                    aria-label={`${WEEKDAY_LABELS[index]} session ${sessionIndex + 1} starts`}
                    value={session.starts}
                    onChange={(event) =>
                      update(index, { ...day, sessions: day.sessions.map((s, i) => (i === sessionIndex ? { ...s, starts: event.target.value } : s)) })
                    }
                    className={field}
                  />
                  <span>to</span>
                  <input
                    type="time"
                    aria-label={`${WEEKDAY_LABELS[index]} session ${sessionIndex + 1} ends`}
                    value={session.ends}
                    onChange={(event) =>
                      update(index, { ...day, sessions: day.sessions.map((s, i) => (i === sessionIndex ? { ...s, ends: event.target.value } : s)) })
                    }
                    className={field}
                  />
                  {day.sessions.length > 1 && (
                    <button
                      type="button"
                      className="text-sm font-semibold text-danger"
                      onClick={() => update(index, { ...day, sessions: day.sessions.filter((_, i) => i !== sessionIndex) })}
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
              <button
                type="button"
                className="w-fit text-sm font-semibold text-brand-ink"
                onClick={() => update(index, { ...day, sessions: [...day.sessions, { starts: "15:00", ends: "18:00" }] })}
              >
                Add session
              </button>
            </div>
          )}
        </fieldset>
      ))}
      <button type="submit" className={`${primary} w-fit`} disabled={pending} data-testid="save-clinic-hours">
        Save hours
      </button>
    </form>
  );
}

function Waitlist({ board }: { board: VaccineBoard }) {
  if (board.waitlist.length === 0) {
    return <p className="card rounded-[22px] px-4 py-4 text-sm text-foreground-muted">Nobody is on a waitlist.</p>;
  }
  return (
    <ul className="card flex flex-col divide-y divide-line rounded-[22px] px-4">
      {board.waitlist.map((person) => (
        <li key={person.id} className="py-3 text-sm">
          <span className="font-medium">{person.name}</span> · {person.vaccine}
          <span className="block text-xs text-foreground-muted">
            {person.phone} · {person.email} · {person.notifiedAt ? "Told it reopened" : "Waiting"}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Links({
  board,
  link,
  pending,
  onMake,
  onOff,
}: {
  board: VaccineBoard;
  link: string | null;
  pending: boolean;
  onMake: () => void;
  onOff: () => void;
}) {
  const url = link && typeof window !== "undefined" ? `${window.location.origin}/api/vaccine-calendar/${link}` : null;
  return (
    <div className="flex flex-col gap-4">
      <section className="card rounded-[22px] px-4 py-4" data-testid="vaccine-calendar">
        <h2 className="text-sm font-semibold">Google Calendar</h2>
        <p className="mt-1 text-sm text-foreground-muted">
          A private link that lists each clinic day with who is coming. In Google Calendar choose Other calendars → + →
          From URL and paste it. Google refreshes it every few hours.
        </p>
        <p className="mt-2 text-xs text-foreground-muted">
          The link shows patients&rsquo; names and phone numbers. Add it only to the pharmacy&rsquo;s Google Workspace
          account covered by your data agreement, and treat it like a password.
        </p>
        {url && (
          <div className="mt-3 rounded-[12px] border border-line px-3 py-2" data-testid="vaccine-calendar-url">
            <p className="break-all font-mono text-xs">{url}</p>
            <button type="button" className={`${secondary} mt-2`} onClick={() => void navigator.clipboard?.writeText(url)}>
              Copy link
            </button>
            <p className="mt-2 text-xs text-foreground-muted">It is shown only now. Making a new link stops this one.</p>
          </div>
        )}
        <p className="mt-3 text-sm">
          {board.calendar.on
            ? `On${board.calendar.lastFetched ? ` · last read ${new Date(board.calendar.lastFetched).toLocaleString("en-CA")}` : " · not read yet"}`
            : "Off"}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={primary} disabled={pending} onClick={onMake} data-testid="vaccine-calendar-make">
            {board.calendar.on ? "Make a new link" : "Make calendar link"}
          </button>
          {board.calendar.on && (
            <button type="button" className={secondary} disabled={pending} onClick={onOff}>
              Turn off
            </button>
          )}
        </div>
        <p className="mt-2 text-xs text-foreground-muted">Only a pharmacist can make or turn off the link.</p>
      </section>

      <section className="card rounded-[22px] px-4 py-4" data-testid="vaccine-email">
        <h2 className="text-sm font-semibold">Email nudges</h2>
        <p className="mt-1 text-sm text-foreground-muted">
          Patients see every update in the chat. An email also tells them to open Medixly; it carries no health details.
        </p>
        <p className="mt-2 text-sm">
          {board.email.connected
            ? `Sending${board.email.lastSent ? ` · last sent ${new Date(board.email.lastSent).toLocaleString("en-CA")}` : ""}`
            : "Not connected. Messages wait in the chat until an email service is added."}
          {board.email.connected && board.email.waiting > 0 ? ` · ${board.email.waiting} waiting` : ""}
        </p>
      </section>
    </div>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import {
  clinicDayLabel,
  hasVaccines,
  replyByLabel,
  timeLeftLabel,
  VACCINE_CHANGED_EVENT,
  type ChatVaccine,
  type MyPoolPlace,
  type VaccineChatData,
} from "@/lib/vaccine/chat";
import { loadVaccineChat, runVaccineAction, type VaccineChatAction } from "@/lib/vaccine/client";
import { ServiceCardFrame } from "./ServiceCardFrame";
import { fieldClass, primaryClass, secondaryClass, StepTitle } from "./ui";

/** Loads the vaccine book for this patient and reloads it after any change. */
function useVaccineChat(pollMs = 0) {
  const [data, setData] = useState<VaccineChatData | null>(null);
  const reload = useCallback(() => {
    void loadVaccineChat().then(setData);
  }, []);
  useEffect(() => {
    reload();
    window.addEventListener(VACCINE_CHANGED_EVENT, reload);
    const timer = pollMs > 0 ? window.setInterval(reload, pollMs) : undefined;
    return () => {
      window.removeEventListener(VACCINE_CHANGED_EVENT, reload);
      if (timer) window.clearInterval(timer);
    };
  }, [reload, pollMs]);
  return { data, setData };
}

type Step =
  | { name: "choose" }
  | { name: "day"; vaccine: ChatVaccine }
  | { name: "details"; vaccine: ChatVaccine; mode: "pool" | "direct" | "waitlist"; date?: string }
  | { name: "done"; vaccine: ChatVaccine; mode: "pool" | "direct" | "waitlist"; status?: string };

/** "+ → Book a vaccine": choose a vaccine, then join its pool, pick a day, or wait. */
export function VaccineBookingCard({ onDiscard }: { onDiscard: () => void }) {
  const { data, setData } = useVaccineChat();
  const [step, setStep] = useState<Step>({ name: "choose" });
  const done = step.name === "done";

  return (
    <ServiceCardFrame
      serviceId="VACCINE"
      phase={done ? "status" : "input"}
      progress={done ? "completed" : "open"}
      active={!done}
      stepKey={step.name}
      reveal={done}
      showDraftWarning={false}
      testId="vaccine-booking"
      onDiscard={done ? undefined : onDiscard}
    >
      {!data ? (
        <p className="text-[13px] text-foreground-muted">Loading vaccines…</p>
      ) : data.mode === "signed-out" ? (
        <p data-testid="vaccine-signed-out">Your session has ended. Reopen Medixly to book a vaccine.</p>
      ) : data.mode === "unavailable" ? (
        <p data-testid="vaccine-unavailable">Vaccine booking isn&apos;t available right now. Please call the pharmacy.</p>
      ) : step.name === "choose" ? (
        <ChooseVaccine
          data={data}
          onChoose={(vaccine) =>
            setStep(
              vaccine.waitlist
                ? { name: "details", vaccine, mode: "waitlist" }
                : vaccine.model === "pool"
                  ? { name: "details", vaccine, mode: "pool" }
                  : { name: "day", vaccine },
            )
          }
        />
      ) : step.name === "day" ? (
        <ChooseDay
          vaccine={data.catalog.find((item) => item.code === step.vaccine.code) ?? step.vaccine}
          onBack={() => setStep({ name: "choose" })}
          onChoose={(date) => setStep({ name: "details", vaccine: step.vaccine, mode: "direct", date })}
        />
      ) : step.name === "details" ? (
        <Details
          data={data}
          vaccine={step.vaccine}
          mode={step.mode}
          date={step.date}
          onBack={() => setStep(step.mode === "direct" ? { name: "day", vaccine: step.vaccine } : { name: "choose" })}
          onDone={(next, status) => {
            setData(next);
            setStep({ name: "done", vaccine: step.vaccine, mode: step.mode, status });
          }}
        />
      ) : (
        <div data-testid="vaccine-booked">
          <StepTitle
            title={
              step.mode === "waitlist"
                ? "You're on the waitlist"
                : step.mode === "direct"
                  ? "You're booked"
                  : step.status === "proposed"
                    ? "A clinic day is ready for you"
                    : "You're in the pool"
            }
            body={`${step.vaccine.name}. Your vaccine card below keeps up to date.`}
          />
          <button type="button" className={`${secondaryClass} mt-3`} onClick={() => setStep({ name: "choose" })}>
            Book another vaccine
          </button>
        </div>
      )}
    </ServiceCardFrame>
  );
}

function ChooseVaccine({ data, onChoose }: { data: VaccineChatData; onChoose: (vaccine: ChatVaccine) => void }) {
  const groups = [
    { id: "covid", title: "COVID-19" },
    { id: "flu", title: "Flu" },
  ] as const;
  return (
    <div>
      <StepTitle title="Which vaccine?" body="One booking is for one person." />
      {groups.map((group) => (
        <section key={group.id} className="mt-3">
          <h5 className="text-[11px] font-semibold uppercase tracking-wide text-foreground-muted">{group.title}</h5>
          <div className="mt-1.5 flex flex-col gap-2">
            {data.catalog
              .filter((vaccine) => vaccine.group === group.id)
              .map((vaccine) => (
                <button
                  key={vaccine.code}
                  type="button"
                  data-testid={`vaccine-option-${vaccine.code}`}
                  onClick={() => onChoose(vaccine)}
                  className="rounded-[16px] border border-line px-3.5 py-2.5 text-left hover:border-line-strong"
                >
                  <span className="block text-[15px] font-semibold">{vaccine.name}</span>
                  <span className="mt-0.5 block text-[12px] text-foreground-muted">{optionHint(vaccine)}</span>
                </button>
              ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function optionHint(vaccine: ChatVaccine): string {
  if (vaccine.waitlist) return "Not available right now · join the waitlist";
  if (vaccine.model === "pool") {
    const more = Math.max(vaccine.dosesPerVial - vaccine.poolCount, 0);
    return `Vial pool ${vaccine.poolCount}/${vaccine.dosesPerVial} · ${more} more to open a vial`;
  }
  return "Pick a clinic day";
}

function ChooseDay({
  vaccine,
  onBack,
  onChoose,
}: {
  vaccine: ChatVaccine;
  onBack: () => void;
  onChoose: (date: string) => void;
}) {
  return (
    <div>
      <StepTitle title={vaccine.name} body="Choose a clinic day. Walk in any time during its hours." />
      <div className="mt-3 flex flex-col gap-2">
        {vaccine.days.map((day) => (
          <button
            key={day.date}
            type="button"
            data-testid={`vaccine-day-${day.date}`}
            onClick={() => onChoose(day.date)}
            className="rounded-[16px] border border-line px-3.5 py-2.5 text-left hover:border-line-strong"
          >
            <span className="block text-[15px] font-semibold">{clinicDayLabel(day.date)}</span>
            <span className="mt-0.5 block text-[12px] text-foreground-muted">{day.hours}</span>
          </button>
        ))}
      </div>
      <button type="button" className={`${secondaryClass} mt-3`} onClick={onBack}>
        Back
      </button>
    </div>
  );
}

function Details({
  data,
  vaccine,
  mode,
  date,
  onBack,
  onDone,
}: {
  data: VaccineChatData;
  vaccine: ChatVaccine;
  mode: "pool" | "direct" | "waitlist";
  date?: string;
  onBack: () => void;
  onDone: (data: VaccineChatData, status?: string) => void;
}) {
  const [name, setName] = useState(data.profile.name);
  const [email, setEmail] = useState(data.profile.email);
  const [phone, setPhone] = useState(data.profile.phone);
  const [consent, setConsent] = useState(false);
  const [senior, setSenior] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const needsSenior = vaccine.requiresSenior && mode === "direct";
  const day = vaccine.days.find((item) => item.date === date);
  const ready =
    name.trim() !== "" && email.trim() !== "" && phone.trim() !== "" && (mode === "waitlist" || consent) && (!needsSenior || senior);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready || pending) return;
        setPending(true);
        setError(null);
        const patient = { name, email, phone, consentGiven: consent, seniorConfirmed: senior };
        const action: VaccineChatAction =
          mode === "pool"
            ? { kind: "join-pool", code: vaccine.code, patient }
            : mode === "waitlist"
              ? { kind: "join-waitlist", code: vaccine.code, patient }
              : { kind: "book-day", code: vaccine.code, date: date ?? "", patient };
        void runVaccineAction(action).then((result) => {
          setPending(false);
          if (result.ok) onDone(result.data, result.status);
          else setError(result.error);
        });
      }}
    >
      <StepTitle
        title={mode === "waitlist" ? `${vaccine.name} waitlist` : vaccine.name}
        body={
          mode === "pool"
            ? `When ${vaccine.dosesPerVial} people have joined, the vial opens and you get a clinic day with 24 hours to confirm.`
            : mode === "waitlist"
              ? "We'll tell you as soon as it can be booked. The first to book gets the dose."
              : day
                ? `${clinicDayLabel(day.date)} · ${day.hours}`
                : ""
        }
      />
      <div className="mt-3 flex flex-col gap-2">
        <label className="text-[13px] font-semibold">
          Full name
          <input data-testid="vaccine-name" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} className={`${fieldClass} mt-1`} />
        </label>
        <label className="text-[13px] font-semibold">
          Email
          <input data-testid="vaccine-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className={`${fieldClass} mt-1`} />
        </label>
        <label className="text-[13px] font-semibold">
          Phone
          <input data-testid="vaccine-phone" type="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} className={`${fieldClass} mt-1`} />
        </label>
        {mode !== "waitlist" && (
          <label className="flex items-start gap-2 text-[13px]">
            <input data-testid="vaccine-consent" type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-0.5 size-4" />
            <span>I consent to receive this vaccine and I have read its information sheet.</span>
          </label>
        )}
        {needsSenior && (
          <label className="flex items-start gap-2 text-[13px]">
            <input data-testid="vaccine-senior" type="checkbox" checked={senior} onChange={(event) => setSenior(event.target.checked)} className="mt-0.5 size-4" />
            <span>I am 65 or older. The pharmacist will check.</span>
          </label>
        )}
      </div>
      {error && (
        <p role="alert" data-testid="vaccine-error" className="mt-2 text-[13px] text-danger">
          {error}
        </p>
      )}
      <div className="mt-3 flex gap-2">
        <button type="button" className={secondaryClass} onClick={onBack}>
          Back
        </button>
        <button type="submit" data-testid="vaccine-submit" className={primaryClass} disabled={!ready || pending}>
          {pending ? "Saving…" : mode === "pool" ? "Join the pool" : mode === "waitlist" ? "Join the waitlist" : "Book this day"}
        </button>
      </div>
    </form>
  );
}

/** The patient's vaccine bookings, kept live at the end of the chat. */
export function VaccineUpdates() {
  const { data } = useVaccineChat(60_000);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  if (!data || !hasVaccines(data.mine)) return null;

  const act = (key: string, action: VaccineChatAction) => {
    setBusy(key);
    setError(null);
    void runVaccineAction(action).then((result) => {
      setBusy(null);
      if (!result.ok) setError(result.error);
    });
  };

  return (
    <article data-testid="vaccine-updates" aria-label="Your vaccines" className="card rounded-[22px] p-[15px]">
      <h3 className="text-[13px] font-bold">Your vaccines</h3>
      <ul className="mt-2 flex flex-col divide-y divide-line">
        {data.mine.pool.map((place) => (
          <li key={place.token} data-testid="vaccine-pool-place" data-status={place.status} className="py-2.5">
            <PoolPlace place={place} now={now} busy={busy} onAct={act} />
          </li>
        ))}
        {data.mine.bookings.map((booking) => (
          <li key={booking.token} data-testid="vaccine-booking-row" className="py-2.5">
            <p className="text-[15px] font-semibold">{booking.vaccine}</p>
            <p className="text-[13px] text-foreground-muted">
              Booked for {clinicDayLabel(booking.clinicDate)} · {booking.hours}
            </p>
            <p className="text-[12px] text-foreground-muted">Confirmation {booking.confirmation}</p>
            <button
              type="button"
              className={`${secondaryClass} mt-2`}
              disabled={busy !== null}
              onClick={() => act(booking.token, { kind: "cancel-booking", token: booking.token })}
            >
              Cancel booking
            </button>
          </li>
        ))}
        {data.mine.waitlist.map((item) => (
          <li key={item.token} data-testid="vaccine-waitlist-row" className="py-2.5">
            <p className="text-[15px] font-semibold">{item.vaccine}</p>
            <p className="text-[13px] text-foreground-muted">On the waitlist. We&apos;ll tell you when it opens.</p>
            <button
              type="button"
              className={`${secondaryClass} mt-2`}
              disabled={busy !== null}
              onClick={() => act(item.token, { kind: "leave-waitlist", token: item.token })}
            >
              Leave waitlist
            </button>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-2 text-[13px] text-danger">
          {error}
        </p>
      )}
      {data.mode === "preview" && (
        <p className="mt-2 text-[12px] text-foreground-muted">Demo: kept on this device only.</p>
      )}
    </article>
  );
}

function PoolPlace({
  place,
  now,
  busy,
  onAct,
}: {
  place: MyPoolPlace;
  now: number;
  busy: string | null;
  onAct: (key: string, action: VaccineChatAction) => void;
}) {
  if (place.status === "in-pool") {
    const more = Math.max(place.capacity - place.poolCount, 0);
    return (
      <>
        <p className="text-[15px] font-semibold">{place.vaccine}</p>
        <p className="text-[13px] text-foreground-muted">
          {place.position ? `#${place.position} in line · ` : ""}
          {place.poolCount}/{place.capacity} in the pool
          {more > 0 ? ` · ${more} more to open a vial` : ""}
        </p>
        <button
          type="button"
          className={`${secondaryClass} mt-2`}
          disabled={busy !== null}
          onClick={() => onAct(place.token, { kind: "cancel-pool", token: place.token })}
        >
          Leave the pool
        </button>
      </>
    );
  }
  if (place.status === "confirmed") {
    return (
      <>
        <p className="text-[15px] font-semibold">{place.vaccine}</p>
        <p className="text-[13px] text-foreground-muted">
          Confirmed for {place.clinicDate ? clinicDayLabel(place.clinicDate) : "your clinic day"}
          {place.hours ? ` · ${place.hours}` : ""}
        </p>
        <button
          type="button"
          className={`${secondaryClass} mt-2`}
          disabled={busy !== null}
          onClick={() => onAct(place.token, { kind: "cancel-pool", token: place.token })}
        >
          Cancel
        </button>
      </>
    );
  }
  const left = place.respondBy ? timeLeftLabel(place.respondBy, now) : null;
  return (
    <>
      <p className="text-[15px] font-semibold">{place.vaccine}: your vial is ready</p>
      <p className="text-[13px]">
        {place.clinicDate ? clinicDayLabel(place.clinicDate) : "Next clinic day"}
        {place.hours ? ` · ${place.hours}` : ""}
      </p>
      {place.respondBy && (
        <p data-testid="vaccine-countdown" className="text-[12px] text-foreground-muted">
          Reply by {replyByLabel(place.respondBy)}
          {left ? ` · ${left}` : ""}. No reply counts as a decline.
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          data-testid="vaccine-confirm"
          className={primaryClass}
          disabled={busy !== null}
          onClick={() => onAct(place.token, { kind: "respond", token: place.token, choice: "confirm" })}
        >
          Confirm
        </button>
        <button
          type="button"
          className={secondaryClass}
          disabled={busy !== null}
          onClick={() => onAct(place.token, { kind: "respond", token: place.token, choice: "change" })}
        >
          Next vial
        </button>
        <button
          type="button"
          className={secondaryClass}
          disabled={busy !== null}
          onClick={() => onAct(place.token, { kind: "respond", token: place.token, choice: "decline" })}
        >
          Decline
        </button>
      </div>
    </>
  );
}

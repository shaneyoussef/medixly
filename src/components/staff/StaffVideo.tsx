"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CallScreen } from "@/components/video/CallScreen";
import { openVideoTransport, VideoError } from "@/lib/video/transport";
import { durationLabel, isOpenCall, preferenceLabel, type VideoCall } from "@/lib/video/types";

const primary =
  "press inline-flex h-9 items-center justify-center rounded-full bg-brand px-4 text-sm font-semibold text-brand-contrast disabled:opacity-60";
const secondary =
  "press inline-flex h-9 items-center justify-center rounded-full border border-line px-4 text-sm font-semibold hover:border-line-strong disabled:opacity-60";

/** Requests waiting for a video call, and the call itself. */
export function StaffVideo() {
  const transport = useMemo(() => openVideoTransport(), []);
  const [calls, setCalls] = useState<VideoCall[] | null>(null);
  const [active, setActive] = useState<VideoCall | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const reload = useCallback(() => {
    void transport
      .queue()
      .then(setCalls)
      .catch(() => setCalls([]));
  }, [transport]);

  useEffect(() => {
    reload();
    const timer = window.setInterval(reload, active ? 10000 : 4000);
    return () => window.clearInterval(timer);
  }, [reload, active]);

  const waiting = (calls ?? []).filter((call) => isOpenCall(call));
  const done = (calls ?? []).filter((call) => !isOpenCall(call)).reverse();

  return (
    <div className="flex flex-col gap-4" data-testid="staff-video">
      <div>
        <h1 className="display text-[32px] leading-[34px]">Video</h1>
        <p className="mt-1 text-sm text-foreground-muted">
          Patients ask for a call from the chat. Start it when you are ready; it rings in their chat. Nothing is recorded.
        </p>
      </div>
      {transport.demo && (
        <p className="card rounded-[18px] px-4 py-3 text-sm text-foreground-muted" data-testid="video-demo">
          Demo: calls work between a patient tab and this tab in the same browser.
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm text-foreground-soft">
          {notice}
        </p>
      )}

      <section className="card rounded-[22px] px-4 py-4">
        <h2 className="text-sm font-semibold">Waiting</h2>
        {calls === null ? (
          <p className="mt-2 text-sm text-foreground-muted">Loading…</p>
        ) : waiting.length === 0 ? (
          <p className="mt-2 text-sm text-foreground-muted">Nobody is waiting for a call.</p>
        ) : (
          <ul className="mt-2 flex flex-col divide-y divide-line">
            {waiting.map((call) => (
              <li key={call.id} className="flex flex-wrap items-center justify-between gap-2 py-3" data-testid="video-request-row">
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{call.patientName ?? "Patient"}</span>
                  <span className="block text-xs text-foreground-muted">
                    {preferenceLabel(call)} · asked {new Date(call.requestedAt).toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit" })}
                    {call.status === "missed" ? " · missed your last call" : ""}
                    {call.status === "ringing" ? " · ringing" : ""}
                    {call.status === "live" ? " · on a call" : ""}
                  </span>
                </span>
                {(call.status === "requested" || call.status === "missed") && (
                  <span className="flex gap-2">
                    <button
                      type="button"
                      className={secondary}
                      onClick={() =>
                        void transport
                          .end(call.id, "close")
                          .then(reload)
                          .catch((error: unknown) => setNotice(error instanceof VideoError ? error.message : "That did not work."))
                      }
                    >
                      Close request
                    </button>
                    <button
                      type="button"
                      className={primary}
                      data-testid="video-start"
                      disabled={active !== null}
                      onClick={() => {
                        setNotice(null);
                        setActive(call);
                      }}
                    >
                      Start call
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {done.length > 0 && (
        <section className="card rounded-[22px] px-4 py-4">
          <h2 className="text-sm font-semibold">Last 24 hours</h2>
          <ul className="mt-2 flex flex-col divide-y divide-line">
            {done.map((call) => (
              <li key={call.id} className="py-2 text-sm">
                {call.patientName ?? "Patient"}
                <span className="text-xs text-foreground-muted">
                  {" "}
                  · {call.status === "ended" ? `call${durationLabel(call) ? ` · ${durationLabel(call)}` : ""}` : call.status}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {active && (
        <CallScreen
          role="pharmacist"
          call={active}
          peerName={active.patientName ?? "Patient"}
          transport={transport}
          onClosed={(outcome) => {
            setActive(null);
            setNotice(outcome === "no-answer" ? "No answer. The request stays open so you can try again." : outcome === "failed" ? "The call could not connect." : "Call ended.");
            reload();
          }}
        />
      )}
    </div>
  );
}

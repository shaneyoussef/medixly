"use client";

import { useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "@/components/ui/Icon";
import { CallSession, cameraProblem, loadIceServers, type CallState } from "@/lib/video/rtc";
import type { VideoTransport } from "@/lib/video/transport";
import type { VideoCall } from "@/lib/video/types";

/**
 * The call itself, full screen. The pharmacist's side makes the offer and
 * rings; the patient's side answers the offer it was rung with. Either side
 * ending the call (or the other device leaving) closes it for both.
 */
export function CallScreen({
  role,
  call,
  peerName,
  transport,
  onClosed,
}: {
  role: "pharmacist" | "patient";
  call: VideoCall;
  peerName: string;
  transport: VideoTransport;
  onClosed: (outcome: "ended" | "no-answer" | "failed") => void;
}) {
  const [state, setState] = useState<CallState>("starting");
  const [problem, setProblem] = useState<string | null>(null);
  const [micOn, setMicOn] = useState(true);
  const [cameraOn, setCameraOn] = useState(true);
  const [ringing, setRinging] = useState(role === "pharmacist");
  const [since, setSince] = useState<number | null>(null);
  const [, tick] = useState(0);
  const localRef = useRef<HTMLVideoElement | null>(null);
  const remoteRef = useRef<HTMLVideoElement | null>(null);
  const sessionRef = useRef<CallSession | null>(null);
  const closedRef = useRef(false);
  const onClosedRef = useRef(onClosed);
  useEffect(() => {
    onClosedRef.current = onClosed;
  }, [onClosed]);

  useEffect(() => {
    let cancelled = false;
    let poll: number | undefined;
    closedRef.current = false;

    const finish = (outcome: "ended" | "no-answer" | "failed") => {
      if (closedRef.current) return;
      closedRef.current = true;
      window.clearInterval(poll);
      sessionRef.current?.close();
      sessionRef.current = null;
      onClosedRef.current(outcome);
    };

    (async () => {
      const iceServers = await loadIceServers();
      if (cancelled) return;
      const session = new CallSession(
        iceServers,
        (next) => {
          setState(next);
          if (next === "connected") setSince((value) => value ?? Date.now());
        },
        (stream) => {
          if (remoteRef.current && remoteRef.current.srcObject !== stream) remoteRef.current.srcObject = stream;
        },
      );
      sessionRef.current = session;
      try {
        const local = await session.openCamera();
        if (localRef.current) localRef.current.srcObject = local;
      } catch (error) {
        setProblem(cameraProblem(error));
        setState("failed");
        return;
      }
      if (cancelled) return;

      try {
        if (role === "pharmacist") {
          await transport.ring(call.id, await session.offer());
        } else {
          if (!call.offer) throw new Error("no-offer");
          await transport.answer(call.id, await session.answer(call.offer));
        }
      } catch (error) {
        setProblem(error instanceof Error && error.message !== "no-offer" ? error.message : "The call could not connect.");
        setState("failed");
        return;
      }
      if (cancelled) return;

      // Watch the call record: the answer arriving, or the other side leaving.
      poll = window.setInterval(async () => {
        const current = await transport.get(call.id).catch(() => null);
        if (closedRef.current || !current) return;
        if (role === "pharmacist" && current.status === "live" && current.answer) {
          setRinging(false);
          await session.accept(current.answer).catch(() => setState("failed"));
        }
        if (current.status === "missed" || current.status === "cancelled" || current.status === "expired") {
          finish(role === "pharmacist" ? "no-answer" : "ended");
        } else if (current.status === "ended") {
          finish("ended");
        }
      }, 1200);
    })();

    return () => {
      cancelled = true;
      window.clearInterval(poll);
      sessionRef.current?.close();
      sessionRef.current = null;
    };
    // The call is set up once per call id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [call.id, role]);

  useEffect(() => {
    if (since === null) return;
    const timer = window.setInterval(() => tick((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [since]);

  const hangUp = async () => {
    await transport.end(call.id).catch(() => undefined);
    if (!closedRef.current) {
      closedRef.current = true;
      sessionRef.current?.close();
      sessionRef.current = null;
      onClosed(state === "failed" ? "failed" : ringing ? "no-answer" : "ended");
    }
  };

  const label =
    problem ??
    (state === "connected"
      ? elapsed(since)
      : state === "reconnecting"
        ? "Reconnecting…"
        : state === "failed"
          ? "The call could not connect. This network may block video calls."
          : ringing
            ? "Calling…"
            : "Connecting…");

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Video call with ${peerName}`}
      data-testid="call-screen"
      data-state={state}
      className="fixed inset-0 z-50 flex flex-col bg-black text-white"
    >
      <video ref={remoteRef} autoPlay playsInline data-testid="remote-video" className="absolute inset-0 size-full object-cover" />
      {state !== "connected" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/60 px-8 text-center">
          <span className="glass-rim inline-flex size-20 items-center justify-center rounded-full bg-white/10 text-2xl font-semibold">
            {initials(peerName)}
          </span>
          <p className="text-lg font-semibold">{peerName}</p>
        </div>
      )}

      <div className="relative z-10 flex justify-center px-4 pt-[max(env(safe-area-inset-top),1rem)]">
        <p className="rounded-full bg-black/40 px-4 py-1.5 text-center text-sm font-medium backdrop-blur-md" data-testid="call-status" role="status">
          {state === "connected" ? `${peerName} · ${label}` : label}
        </p>
      </div>

      <video
        ref={localRef}
        autoPlay
        playsInline
        muted
        data-testid="local-video"
        className={`glass-rim absolute right-4 top-[calc(max(env(safe-area-inset-top),1rem)+3rem)] z-10 aspect-[3/4] w-[28vw] max-w-40 rounded-2xl bg-neutral-800 object-cover ${cameraOn ? "" : "opacity-0"} [transform:scaleX(-1)]`}
      />

      <div className="relative z-10 mt-auto flex justify-center px-4 pb-[max(env(safe-area-inset-bottom),1.25rem)]">
        <div className="flex items-center gap-3 rounded-full bg-black/40 p-2 backdrop-blur-md">
          <RoundButton
            label={micOn ? "Mute" : "Unmute"}
            icon={micOn ? "mic" : "micOff"}
            pressed={!micOn}
            onClick={() => {
              sessionRef.current?.setMicrophone(!micOn);
              setMicOn(!micOn);
            }}
          />
          <RoundButton
            label={cameraOn ? "Turn camera off" : "Turn camera on"}
            icon={cameraOn ? "video" : "videoOff"}
            pressed={!cameraOn}
            onClick={() => {
              sessionRef.current?.setCamera(!cameraOn);
              setCameraOn(!cameraOn);
            }}
          />
          <RoundButton
            label="Switch camera"
            icon="flip"
            onClick={() => {
              void sessionRef.current?.flipCamera().then((stream) => {
                if (stream && localRef.current) localRef.current.srcObject = stream;
              });
            }}
          />
          <button
            type="button"
            aria-label="End call"
            data-testid="end-call"
            onClick={() => void hangUp()}
            className="inline-flex size-14 items-center justify-center rounded-full bg-[#ff3b30] text-white"
          >
            <Icon name="hangup" className="size-6" />
          </button>
        </div>
      </div>
    </div>
  );
}

function RoundButton({ label, icon, pressed = false, onClick }: { label: string; icon: IconName; pressed?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={`glass-rim inline-flex size-12 items-center justify-center rounded-full ${pressed ? "bg-white text-black" : "bg-white/15 text-white"}`}
    >
      <Icon name={icon} className="size-5" />
    </button>
  );
}

function initials(name: string): string {
  return name
    .replace(/R\.Ph/i, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function elapsed(since: number | null): string {
  if (since === null) return "0:00";
  const seconds = Math.max(0, Math.floor((Date.now() - since) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

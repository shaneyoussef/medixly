"use client";

import { patientVideo, usePatientVideo } from "@/lib/video/usePatientVideo";
import { CallScreen } from "./CallScreen";

/**
 * Lives in the chat shell: rings wherever the patient is in the chat, and
 * holds the call screen once they join.
 */
export function PatientVideoCall() {
  const { call, joined, error } = usePatientVideo();
  if (!call) return null;
  const peer = call.pharmacistName ?? "Your pharmacist";

  if (joined && (call.status === "ringing" || call.status === "live")) {
    return <CallScreen role="patient" call={call} peerName={peer} transport={patientVideo.transport()} onClosed={() => patientVideo.leave()} />;
  }
  if (call.status !== "ringing") return null;
  return (
    <div className="pointer-events-auto fixed inset-x-3 top-[calc(var(--header-h,4.75rem)+0.5rem)] z-40 mx-auto max-w-md" role="alertdialog" aria-label="Incoming video call">
      <div className="card flex items-center gap-3 rounded-[22px] px-4 py-3" data-testid="video-ringing">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold">{peer}</p>
          <p className="text-[13px] text-foreground-muted">Video call · nothing is recorded</p>
          {error && <p className="text-[12px] text-danger">{error}</p>}
        </div>
        <button type="button" onClick={() => void patientVideo.notNow()} className="rounded-full border border-line px-3 py-2 text-[13px] font-semibold">
          Not now
        </button>
        <button type="button" data-testid="video-join" onClick={patientVideo.join} className="rounded-full bg-[#34c759] px-4 py-2 text-[13px] font-semibold text-white">
          Join
        </button>
      </div>
    </div>
  );
}

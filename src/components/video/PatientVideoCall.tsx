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
      <div className="card navy flex items-center gap-3 px-4 py-3" data-testid="video-ringing">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{peer}</p>
          <p className="text-xs text-foreground-muted">Video call · nothing is recorded</p>
          {error && <p className="text-xs text-danger">{error}</p>}
        </div>
        <button type="button" onClick={() => void patientVideo.notNow()} className="btn-quiet btn-small">
          Not now
        </button>
        <button type="button" data-testid="video-join" onClick={patientVideo.join} className="btn btn-small">
          Join
        </button>
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import { patientVideo, usePatientVideo } from "@/lib/video/usePatientVideo";
import { durationLabel, isOpenCall, preferenceLabel, type VideoPreference } from "@/lib/video/types";
import { ServiceCardFrame } from "./ServiceCardFrame";
import { needsSignIn, useChatViewer } from "../viewerContext";
import { signInToSend } from "@/lib/chat/pendingSend";
import { ChoiceButton, fieldClass, primaryClass, secondaryClass, StepTitle } from "./ui";

/** + → Video consultation: ask for a call, then follow it here. */
export function VideoCallCard({ onDiscard }: { onDiscard: () => void }) {
  const { call, loaded, error } = usePatientVideo();
  const [preference, setPreference] = useState<VideoPreference>("now");
  const [timeText, setTimeText] = useState("");
  const viewer = useChatViewer();
  const [pending, setPending] = useState(false);
  const current = call && isOpenCall(call) ? call : null;
  const open = current !== null;
  const finished = call && !open ? call : null;

  return (
    <ServiceCardFrame
      serviceId="VIDEO_CALL"
      phase={open ? "status" : "input"}
      progress={open ? "submitted" : "open"}
      active={!open}
      reveal={open}
      showDraftWarning={false}
      testId="video-card"
      onDiscard={open ? undefined : onDiscard}
    >
      {!loaded ? (
        <p className="text-[13px] text-foreground-muted">Loading…</p>
      ) : current ? (
        <div data-testid="video-requested" data-status={current.status}>
          <StepTitle
            title={
              current.status === "ringing"
                ? `${current.pharmacistName ?? "Your pharmacist"} is calling`
                : current.status === "live"
                  ? "You're on a video call"
                  : current.status === "missed"
                    ? "Your pharmacist tried to call"
                    : "Video call requested"
            }
            body={
              current.status === "missed"
                ? "They will try again. Keep Medixly open, or cancel if you no longer need the current."
                : `${preferenceLabel(current)}. Your pharmacist will call you here in the chat. Keep Medixly open; nothing is recorded.`
            }
          />
          <div className="mt-3 flex flex-wrap gap-2">
            {current.status === "ringing" && (
              <button type="button" className={primaryClass} data-testid="video-join-card" onClick={patientVideo.join}>
                Join call
              </button>
            )}
            {current.status !== "live" && (
              <button type="button" className={secondaryClass} data-testid="video-cancel" onClick={() => void patientVideo.cancel()}>
                Cancel request
              </button>
            )}
          </div>
        </div>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const time = preference === "time" ? timeText : null;
            if (needsSignIn(viewer)) {
              signInToSend({ kind: "video", preference, time });
              return;
            }
            setPending(true);
            void patientVideo.request(preference, time).finally(() => setPending(false));
          }}
        >
          {finished?.status === "ended" && (
            <p className="mb-3 text-[13px] text-foreground-muted" data-testid="video-last-call">
              Last call with {finished.pharmacistName ?? "your pharmacist"}
              {durationLabel(finished) ? ` · ${durationLabel(finished)}` : ""}
            </p>
          )}
          <StepTitle title="When would you like the call?" body="A pharmacist calls you here by video. Nothing is recorded." />
          <div className="mt-3 flex flex-col gap-2" role="group" aria-label="When would you like the call?">
            <ChoiceButton testId="video-now" pressed={preference === "now"} onClick={() => setPreference("now")}>
              As soon as possible
            </ChoiceButton>
            <ChoiceButton testId="video-today" pressed={preference === "today"} onClick={() => setPreference("today")}>
              Later today
            </ChoiceButton>
            <ChoiceButton testId="video-time" pressed={preference === "time"} onClick={() => setPreference("time")}>
              At a time that suits me
            </ChoiceButton>
          </div>
          {preference === "time" && (
            <label className="mt-3 block text-[13px] font-semibold">
              What time?
              <input
                data-testid="video-time-text"
                value={timeText}
                maxLength={60}
                placeholder="e.g. after 3 PM"
                onChange={(event) => setTimeText(event.target.value)}
                className={`${fieldClass} mt-1`}
              />
            </label>
          )}
          {error && (
            <p role="alert" className="mt-2 text-[13px] text-danger">
              {error}
            </p>
          )}
          <button
            type="submit"
            data-testid="video-request"
            className={`${primaryClass} mt-3`}
            disabled={pending || (preference === "time" && timeText.trim() === "")}
          >
            {pending ? "Sending…" : "Ask for a video call"}
          </button>
        </form>
      )}
    </ServiceCardFrame>
  );
}

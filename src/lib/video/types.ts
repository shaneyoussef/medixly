export type VideoStatus = "requested" | "ringing" | "live" | "ended" | "cancelled" | "missed" | "expired";
export type VideoPreference = "now" | "today" | "time";

export interface VideoCall {
  readonly id: string;
  readonly status: VideoStatus;
  readonly preference: VideoPreference;
  readonly preferredTime: string | null;
  readonly patientName: string | null;
  readonly pharmacistName: string | null;
  readonly offer: string | null;
  readonly answer: string | null;
  readonly requestedAt: string;
  readonly ringingAt: string | null;
  readonly answeredAt: string | null;
  readonly endedAt: string | null;
}

/** Open means a pharmacist can still call. */
export function isOpenCall(call: VideoCall | null): boolean {
  return call !== null && (call.status === "requested" || call.status === "ringing" || call.status === "live" || call.status === "missed");
}

export function preferenceLabel(call: Pick<VideoCall, "preference" | "preferredTime">): string {
  if (call.preference === "now") return "As soon as possible";
  if (call.preference === "today") return "Later today";
  return call.preferredTime ?? "At a set time";
}

/** "12 min" / "under a minute". */
export function durationLabel(call: Pick<VideoCall, "answeredAt" | "endedAt">): string | null {
  if (!call.answeredAt || !call.endedAt) return null;
  const minutes = Math.round((Date.parse(call.endedAt) - Date.parse(call.answeredAt)) / 60000);
  return minutes < 1 ? "under a minute" : `${minutes} min`;
}

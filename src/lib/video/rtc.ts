"use client";

/**
 * One direct, encrypted WebRTC call between two devices.
 *
 * Connection details are exchanged in one piece each way (the offer and the
 * answer carry every network candidate), so a slow database round trip only
 * delays the start and never breaks the call. Media is always encrypted
 * (DTLS-SRTP); a relay server, when one is needed, cannot see it.
 */

export type CallState = "starting" | "connecting" | "connected" | "reconnecting" | "failed" | "closed";

const GATHER_LIMIT_MS = 4000;

export async function loadIceServers(): Promise<RTCIceServer[]> {
  try {
    const response = await fetch("/api/video/ice", { cache: "no-store" });
    if (!response.ok) return [];
    const data = (await response.json()) as { iceServers?: RTCIceServer[] };
    return Array.isArray(data.iceServers) ? data.iceServers : [];
  } catch {
    return [];
  }
}

function gathered(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      pc.removeEventListener("icegatheringstatechange", check);
      window.clearTimeout(timer);
      resolve();
    };
    const check = () => {
      if (pc.iceGatheringState === "complete") done();
    };
    const timer = window.setTimeout(done, GATHER_LIMIT_MS);
    pc.addEventListener("icegatheringstatechange", check);
  });
}

export class CallSession {
  readonly pc: RTCPeerConnection;
  local: MediaStream | null = null;
  readonly remote = new MediaStream();
  private facing: "user" | "environment" = "user";

  constructor(
    iceServers: RTCIceServer[],
    private readonly onState: (state: CallState) => void,
    private readonly onRemote: (stream: MediaStream) => void,
  ) {
    this.pc = new RTCPeerConnection({ iceServers });
    this.pc.addEventListener("track", (event) => {
      if (!this.remote.getTracks().includes(event.track)) this.remote.addTrack(event.track);
      this.onRemote(this.remote);
    });
    this.pc.addEventListener("connectionstatechange", () => {
      const state = this.pc.connectionState;
      if (state === "connected") this.onState("connected");
      else if (state === "disconnected") this.onState("reconnecting");
      else if (state === "failed") this.onState("failed");
      else if (state === "closed") this.onState("closed");
    });
  }

  async openCamera(): Promise<MediaStream> {
    this.local = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
      video: { facingMode: this.facing, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
    for (const track of this.local.getTracks()) this.pc.addTrack(track, this.local);
    return this.local;
  }

  /** The pharmacist's side: returns the offer to send. */
  async offer(): Promise<string> {
    this.onState("connecting");
    await this.pc.setLocalDescription(await this.pc.createOffer());
    await gathered(this.pc);
    return this.pc.localDescription?.sdp ?? "";
  }

  /** The patient's side: takes the offer, returns the answer to send. */
  async answer(offer: string): Promise<string> {
    this.onState("connecting");
    await this.pc.setRemoteDescription({ type: "offer", sdp: offer });
    await this.pc.setLocalDescription(await this.pc.createAnswer());
    await gathered(this.pc);
    return this.pc.localDescription?.sdp ?? "";
  }

  async accept(answer: string): Promise<void> {
    if (this.pc.signalingState !== "have-local-offer") return;
    await this.pc.setRemoteDescription({ type: "answer", sdp: answer });
  }

  setMicrophone(on: boolean): void {
    for (const track of this.local?.getAudioTracks() ?? []) track.enabled = on;
  }

  setCamera(on: boolean): void {
    for (const track of this.local?.getVideoTracks() ?? []) track.enabled = on;
  }

  /** Front or back camera, without renegotiating the call. */
  async flipCamera(): Promise<MediaStream | null> {
    if (!this.local) return null;
    this.facing = this.facing === "user" ? "environment" : "user";
    const next = await navigator.mediaDevices.getUserMedia({ video: { facingMode: this.facing } });
    const track = next.getVideoTracks()[0];
    const sender = this.pc.getSenders().find((item) => item.track?.kind === "video");
    if (!track || !sender) return null;
    const old = this.local.getVideoTracks()[0];
    await sender.replaceTrack(track);
    if (old) {
      this.local.removeTrack(old);
      old.stop();
    }
    this.local.addTrack(track);
    return this.local;
  }

  close(): void {
    for (const track of this.local?.getTracks() ?? []) track.stop();
    this.pc.getSenders().forEach((sender) => sender.track?.stop());
    this.pc.close();
  }
}

export function cameraProblem(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError") return "Allow the camera and microphone for Medixly in your browser settings, then try again.";
  if (name === "NotFoundError") return "No camera or microphone was found on this device.";
  if (name === "NotReadableError") return "Another app is using the camera. Close it and try again.";
  return "The camera could not start. Please try again.";
}

"use client";

import { useEffect, useSyncExternalStore } from "react";
import { openVideoTransport, VideoError, type VideoTransport } from "./transport";
import { isOpenCall, type VideoCall, type VideoPreference } from "./types";

/**
 * The patient's one current video call, shared by the chat card and the
 * incoming-call banner. Checks often while a call is open, rarely otherwise.
 */

interface Snapshot {
  readonly call: VideoCall | null;
  readonly loaded: boolean;
  readonly joined: boolean;
  readonly error: string | null;
}

let snapshot: Snapshot = { call: null, loaded: false, joined: false, error: null };
let transport: VideoTransport | null = null;
const listeners = new Set<() => void>();
let timer: number | undefined;

function set(next: Partial<Snapshot>) {
  snapshot = { ...snapshot, ...next };
  for (const listener of listeners) listener();
}

function getTransport(): VideoTransport {
  transport ??= openVideoTransport();
  return transport;
}

async function refresh() {
  try {
    const call = await getTransport().mine();
    // Joined stays true only while there is a call to be on.
    const joined = snapshot.joined && (call?.status === "ringing" || call?.status === "live");
    const same =
      call?.id === snapshot.call?.id && call?.status === snapshot.call?.status && call?.offer === snapshot.call?.offer;
    if (!same || !snapshot.loaded || joined !== snapshot.joined) set({ call, loaded: true, joined });
  } catch {
    if (!snapshot.loaded) set({ loaded: true });
  }
  schedule();
}

function schedule() {
  window.clearTimeout(timer);
  if (listeners.size === 0) return;
  const fast = isOpenCall(snapshot.call) || document.visibilityState === "visible";
  timer = window.setTimeout(() => void refresh(), isOpenCall(snapshot.call) ? 2000 : fast ? 10000 : 30000);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) void refresh();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.clearTimeout(timer);
  };
}

async function act(run: (t: VideoTransport) => Promise<unknown>) {
  try {
    await run(getTransport());
    set({ error: null });
  } catch (error) {
    set({ error: error instanceof VideoError ? error.message : "That did not work. Please try again." });
  }
  await refresh();
}

export const patientVideo = {
  request: (preference: VideoPreference, time: string | null) => act((t) => t.request(preference, time)),
  cancel: () => (snapshot.call ? act((t) => t.end(snapshot.call!.id)) : Promise.resolve()),
  notNow: () => (snapshot.call ? act((t) => t.end(snapshot.call!.id, "not-now")) : Promise.resolve()),
  join: () => set({ joined: true, error: null }),
  leave: () => {
    set({ joined: false });
    void refresh();
  },
  transport: () => getTransport(),
};

/** Tests start from a clean slate. */
export function resetPatientVideo() {
  snapshot = { call: null, loaded: false, joined: false, error: null };
  transport = null;
}

const serverSnapshot: Snapshot = { call: null, loaded: false, joined: false, error: null };

export function usePatientVideo(): Snapshot {
  const value = useSyncExternalStore(subscribe, () => snapshot, () => serverSnapshot);
  useEffect(() => {
    const wake = () => void refresh();
    document.addEventListener("visibilitychange", wake);
    return () => document.removeEventListener("visibilitychange", wake);
  }, []);
  return value;
}

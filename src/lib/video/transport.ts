"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { VideoCall, VideoPreference, VideoStatus } from "./types";

/**
 * Where call state lives. Connected, it is the `video_call` row, changed only
 * through the database functions, as the signed-in user. Not connected (the
 * demo), it is kept in this browser so a patient tab and a pharmacist tab can
 * call each other.
 */
export interface VideoTransport {
  readonly demo: boolean;
  mine(): Promise<VideoCall | null>;
  get(id: string): Promise<VideoCall | null>;
  queue(): Promise<VideoCall[]>;
  request(preference: VideoPreference, time: string | null): Promise<string>;
  ring(id: string, offer: string): Promise<void>;
  answer(id: string, answer: string): Promise<void>;
  end(id: string, reason?: "hangup" | "not-now" | "close"): Promise<void>;
}

export class VideoError extends Error {}

export function openVideoTransport(): VideoTransport {
  const client = createSupabaseBrowserClient();
  return client ? databaseTransport(client) : demoTransport();
}

const COLUMNS =
  "id, status, preference, preferred_time, pharmacist_name, offer, answer, requested_at, ringing_at, answered_at, ended_at, patient_id";

function toCall(row: Record<string, unknown>, patientName: string | null = null): VideoCall {
  const text = (value: unknown) => (typeof value === "string" ? value : null);
  return {
    id: String(row.id),
    status: row.status as VideoStatus,
    preference: row.preference as VideoPreference,
    preferredTime: text(row.preferred_time),
    patientName,
    pharmacistName: text(row.pharmacist_name),
    offer: text(row.offer),
    answer: text(row.answer),
    requestedAt: text(row.requested_at) ?? new Date().toISOString(),
    ringingAt: text(row.ringing_at),
    answeredAt: text(row.answered_at),
    endedAt: text(row.ended_at),
  };
}

function friendly(error: { message?: string } | null): VideoError {
  const message = error?.message ?? "";
  return new VideoError(/^[A-Z][^\n]{3,160}[.!]$/.test(message) ? message : "That did not work. Please try again.");
}

function databaseTransport(client: SupabaseClient): VideoTransport {
  const run = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw friendly(error);
    return data;
  };
  return {
    demo: false,
    async mine() {
      const { data: auth } = await client.auth.getUser();
      if (!auth.user) return null;
      const { data } = await client
        .from("video_call")
        .select(COLUMNS)
        .eq("patient_id", auth.user.id)
        .order("requested_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      return data ? toCall(data) : null;
    },
    async get(id) {
      const { data } = await client.from("video_call").select(COLUMNS).eq("id", id).maybeSingle();
      return data ? toCall(data) : null;
    },
    async queue() {
      const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const { data } = await client
        .from("video_call")
        .select(COLUMNS)
        .gte("updated_at", since)
        .order("requested_at", { ascending: true })
        .limit(100);
      const rows = (data ?? []) as Record<string, unknown>[];
      const ids = [...new Set(rows.map((row) => row.patient_id).filter((id): id is string => typeof id === "string"))];
      const names = new Map<string, string>();
      if (ids.length > 0) {
        const { data: profiles } = await client.from("patient_profile").select("id, full_name, phone_e164").in("id", ids);
        for (const profile of (profiles ?? []) as Record<string, unknown>[]) {
          const name = typeof profile.full_name === "string" && profile.full_name.trim() ? profile.full_name : profile.phone_e164;
          names.set(String(profile.id), typeof name === "string" && name ? name : "Guest patient");
        }
      }
      return rows.map((row) => toCall(row, names.get(String(row.patient_id)) ?? "Guest patient"));
    },
    async request(preference, time) {
      return String(await run("video_request", { p_preference: preference, p_time: time }));
    },
    async ring(id, offer) {
      await run("video_ring", { p_call: id, p_offer: offer });
    },
    async answer(id, answer) {
      await run("video_answer", { p_call: id, p_answer: answer });
    },
    async end(id, reason = "hangup") {
      await run("video_end", { p_call: id, p_reason: reason });
    },
  };
}

// ---------------------------------------------------------------------------
// Demo: one call record in this browser, shared by its tabs
// ---------------------------------------------------------------------------

const DEMO_KEY = "medixly.video.demoCall";
let memory: VideoCall | null = null;

function readDemo(): VideoCall | null {
  try {
    const saved = window.localStorage.getItem(DEMO_KEY);
    if (saved) return JSON.parse(saved) as VideoCall;
    return saved === null ? memory : null;
  } catch {
    return memory;
  }
}

function writeDemo(call: VideoCall | null): void {
  memory = call;
  try {
    if (call) window.localStorage.setItem(DEMO_KEY, JSON.stringify(call));
    else window.localStorage.removeItem(DEMO_KEY);
  } catch {
    // The memory copy is enough for one tab.
  }
}

export function resetDemoVideo(): void {
  writeDemo(null);
}

function demoTransport(): VideoTransport {
  const now = () => new Date().toISOString();
  const update = (id: string, change: (call: VideoCall) => VideoCall | string) => {
    const call = readDemo();
    if (!call || call.id !== id) throw new VideoError("That call was not found.");
    const next = change(call);
    if (typeof next === "string") throw new VideoError(next);
    writeDemo(next);
  };
  return {
    demo: true,
    async mine() {
      return readDemo();
    },
    async get(id) {
      const call = readDemo();
      return call?.id === id ? call : null;
    },
    async queue() {
      const call = readDemo();
      return call ? [{ ...call, patientName: "Demo patient" }] : [];
    },
    async request(preference, time) {
      const open = readDemo();
      if (open && ["requested", "ringing", "live", "missed"].includes(open.status)) {
        throw new VideoError("You already asked for a video call. Your pharmacist will call you here.");
      }
      if (preference === "time" && !time?.trim()) throw new VideoError('Write the time that suits you, like "after 3 PM".');
      const id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `demo-${Date.now()}`;
      writeDemo({
        id,
        status: "requested",
        preference,
        preferredTime: preference === "time" ? (time?.trim() ?? null) : null,
        patientName: null,
        pharmacistName: null,
        offer: null,
        answer: null,
        requestedAt: now(),
        ringingAt: null,
        answeredAt: null,
        endedAt: null,
      });
      return id;
    },
    async ring(id, offer) {
      update(id, (call) =>
        call.status === "requested" || call.status === "missed"
          ? { ...call, status: "ringing", offer, answer: null, pharmacistName: "Sara Demo R.Ph", ringingAt: now() }
          : "This call is no longer waiting.",
      );
    },
    async answer(id, answer) {
      update(id, (call) => (call.status === "ringing" ? { ...call, status: "live", answer, answeredAt: now() } : "The pharmacist is no longer calling."));
    },
    async end(id, reason = "hangup") {
      update(id, (call) => {
        const status: VideoStatus =
          call.status === "live"
            ? "ended"
            : call.status === "ringing" && reason === "not-now"
              ? "missed"
              : reason === "close" || call.status === "requested" || call.status === "missed"
                ? "cancelled"
                : "missed";
        return {
          ...call,
          status,
          offer: null,
          answer: null,
          endedAt: status === "ended" || status === "cancelled" ? now() : call.endedAt,
        };
      });
    },
  };
}

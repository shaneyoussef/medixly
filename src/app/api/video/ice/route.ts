import { createHmac } from "node:crypto";
import { getViewer } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

/**
 * Network helpers for a video call, handed out only to signed-in users.
 *
 * A relay (TURN) is used only when two devices cannot reach each other
 * directly; media stays encrypted through it. Configure one of:
 *   VIDEO_TURN_URLS + VIDEO_TURN_SECRET   your own relay (e.g. coturn in Canada)
 *   CLOUDFLARE_TURN_KEY_ID + CLOUDFLARE_TURN_KEY_TOKEN   Cloudflare's relay
 * With neither, calls connect directly (most networks) and may fail on
 * strict ones.
 */
const STUN: RTCIceServer = { urls: "stun:stun.cloudflare.com:3478" };
const TTL_SECONDS = 3 * 3600;

export async function GET() {
  // The demo calls between two tabs of one browser; no outside servers.
  if (!isSupabaseConfigured()) return json({ iceServers: [] });
  const viewer = await getViewer();
  if (!viewer) return json({ error: "Sign in first." }, 401);

  const own = ownRelay(viewer.id);
  if (own) return json({ iceServers: [STUN, own] });
  const cloudflare = await cloudflareRelay();
  if (cloudflare) return json({ iceServers: cloudflare });
  return json({ iceServers: [STUN] });
}

function ownRelay(userId: string): RTCIceServer | null {
  const urls = process.env.VIDEO_TURN_URLS?.split(",").map((url) => url.trim()).filter(Boolean);
  const secret = process.env.VIDEO_TURN_SECRET;
  if (!urls?.length || !secret) return null;
  // coturn "use-auth-secret": short-lived credentials, nothing stored.
  const username = `${Math.floor(Date.now() / 1000) + TTL_SECONDS}:${userId}`;
  const credential = createHmac("sha1", secret).update(username).digest("base64");
  return { urls, username, credential };
}

async function cloudflareRelay(): Promise<RTCIceServer[] | null> {
  const keyId = process.env.CLOUDFLARE_TURN_KEY_ID;
  const token = process.env.CLOUDFLARE_TURN_KEY_TOKEN;
  if (!keyId || !token) return null;
  try {
    const response = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${keyId}/credentials/generate-ice-servers`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ ttl: TTL_SECONDS }),
      cache: "no-store",
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { iceServers?: RTCIceServer | RTCIceServer[] };
    if (!data.iceServers) return null;
    return Array.isArray(data.iceServers) ? data.iceServers : [data.iceServers];
  } catch {
    return null;
  }
}

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

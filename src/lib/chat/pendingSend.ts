"use client";

import type { ServiceCardEntry } from "./state";
import type { VideoPreference } from "@/lib/video/types";

/**
 * Something the patient finished before signing in. It waits in this browser
 * tab only (sessionStorage), for at most an hour, while they sign in or sign
 * up; back in the chat it is sent as if they had just tapped Send. Closing the
 * tab discards it.
 */
export type PendingSend =
  | { readonly kind: "card"; readonly entry: ServiceCardEntry }
  | { readonly kind: "message"; readonly text: string }
  | { readonly kind: "video"; readonly preference: VideoPreference; readonly time: string | null }
  | { readonly kind: "vaccine"; readonly plan: unknown };

const KEY = "medixly.pendingSend";
const MAX_AGE_MS = 60 * 60 * 1000;

export function savePendingSend(pending: PendingSend): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), pending }));
  } catch {
    // Storage refused (private window): the patient fills the card again after sign-in.
  }
}

/** Reads and removes what was waiting, so it is sent once. */
export function takePendingSend(now = Date.now()): PendingSend | null {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    window.sessionStorage.removeItem(KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as { at?: number; pending?: PendingSend };
    if (!saved.pending || typeof saved.at !== "number" || now - saved.at > MAX_AGE_MS) return null;
    return saved.pending;
  } catch {
    return null;
  }
}

/** Written by public/landing/app.js; the name and shape must stay the same there. */
const WEBSITE_KEY = "medixly.websiteMessage";
const WEBSITE_MAX_AGE_MS = 5 * 60 * 1000;

/**
 * The message a visitor typed on the website's homepage before landing in the
 * chat. It travels in this tab's sessionStorage, never in the web address, and
 * is removed as it is read. One that is more than a few minutes old is dropped,
 * so a page that never finished opening can't send it as a surprise later.
 */
export function takeWebsiteMessage(now = Date.now()): string | null {
  try {
    const raw = window.sessionStorage.getItem(WEBSITE_KEY);
    window.sessionStorage.removeItem(WEBSITE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as { at?: unknown; text?: unknown };
    if (typeof saved.at !== "number" || now - saved.at > WEBSITE_MAX_AGE_MS) return null;
    return typeof saved.text === "string" ? saved.text.trim() || null : null;
  } catch {
    return null;
  }
}

/** The sign-in page, returning to the chat to finish what was started. */
export function signInHref(accountRequired: boolean): string {
  const next = encodeURIComponent("/chat?resume=1");
  return `/sign-in?next=${next}${accountRequired ? "&account=1" : ""}`;
}

/** Keep what the patient finished, then go to the sign-in page. */
export function signInToSend(pending: PendingSend, accountRequired = false): void {
  savePendingSend(pending);
  window.location.assign(signInHref(accountRequired));
}

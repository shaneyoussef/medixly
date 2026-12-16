import "server-only";

import { cookies } from "next/headers";
import type { Identifier, IdentifierChannel } from "./validation";

/**
 * Holds the identifier a two-step flow is working on: the channel and the
 * value (a mobile number or an email address).
 *
 * It lives in a short-lived, httpOnly cookie rather than in the URL:
 * personal details must not appear in links, browser history, server logs or
 * analytics, and the browser must not be able to read or edit this value.
 */
export type PendingPhonePurpose = "signin" | "upgrade" | "attach";

const COOKIE_NAMES: Record<PendingPhonePurpose, string> = {
  signin: "medixly_signin_phone",
  upgrade: "medixly_upgrade_phone",
  attach: "medixly_attach_phone",
};

const WINDOW_SECONDS = 15 * 60;

export async function rememberPendingPhone(
  purpose: PendingPhonePurpose,
  identifier: Identifier,
): Promise<void> {
  const store = await cookies();
  // channel:value — neither a valid email nor an E.164 number contains ":".
  store.set(COOKIE_NAMES[purpose], `${identifier.channel}:${identifier.value}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: WINDOW_SECONDS,
  });
}

export async function readPendingPhone(
  purpose: PendingPhonePurpose,
): Promise<Identifier | null> {
  const store = await cookies();
  const raw = store.get(COOKIE_NAMES[purpose])?.value;
  if (!raw) return null;
  const separator = raw.indexOf(":");
  if (separator <= 0) return null;
  const channel = raw.slice(0, separator) as IdentifierChannel;
  if (channel !== "email" && channel !== "phone") return null;
  return { channel, value: raw.slice(separator + 1) };
}

export async function clearPendingPhone(purpose: PendingPhonePurpose): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE_NAMES[purpose]);
}

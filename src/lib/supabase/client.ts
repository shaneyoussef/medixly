"use client";

import { createBrowserClient } from "@supabase/ssr";
import { readSupabaseConfig } from "./config";

/**
 * Browser client. Returns null when Supabase is not configured so callers are
 * forced to handle the "not connected yet" case instead of pretending.
 */
export function createSupabaseBrowserClient() {
  const config = readSupabaseConfig();
  if (!config) return null;
  return createBrowserClient(config.url, config.publishableKey, {
    auth: {
      // Passkeys are an opt-in preview feature of the client library.
      experimental: { passkey: true },
    },
  });
}

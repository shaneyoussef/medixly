import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * The secret-key client. It bypasses Row Level Security entirely, so it has
 * exactly one job: writing to `audit_event`, which no API role may touch.
 *
 * It must never read or write patient data. Anything done on behalf of a
 * signed-in person goes through createSupabaseServerClient so RLS applies.
 *
 * Returns null when the key is absent (local development), so audit writes
 * skip quietly instead of breaking sign-in on a developer's machine.
 */
export function createSupabaseServiceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey) return null;

  return createClient(url, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

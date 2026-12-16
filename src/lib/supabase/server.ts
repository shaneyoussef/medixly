import "server-only";

import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { readSupabaseConfig } from "./config";

/**
 * Per-request server client, scoped to the signed-in user.
 *
 * User actions always run through this client so Row Level Security applies.
 * Privileged work needs a separate, deliberate path that re-checks the actor
 * and the record, because the secret key bypasses RLS entirely.
 */
export async function createSupabaseServerClient() {
  const config = readSupabaseConfig();
  if (!config) return null;

  const cookieStore = await cookies();

  return createServerClient(config.url, config.publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components cannot set cookies. The proxy refreshes the
          // session instead, so this is safe to ignore here.
        }
      },
    },
  });
}

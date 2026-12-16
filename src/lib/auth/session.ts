import "server-only";

import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface Viewer {
  readonly id: string;
  /** True for an anonymous session: a real auth user with no proven identity. */
  readonly isGuest: boolean;
  readonly phone: string | null;
  readonly email: string | null;
  readonly fullName: string | null;
  /** How the account signs in ("phone", "email", "google", ...). */
  readonly providers: readonly string[];
}

/**
 * The one place the server asks "who is this?".
 *
 * Uses getUser(), which verifies the token with Supabase, rather than reading
 * an unverified cookie. Memoised per render so a page can ask repeatedly.
 */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;

  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;

  const user = data.user;
  const metadata = user.user_metadata as { full_name?: unknown } | null;
  const fullName = typeof metadata?.full_name === "string" ? metadata.full_name : null;

  const appMetadata = user.app_metadata as { providers?: unknown; provider?: unknown } | null;
  const providers = Array.isArray(appMetadata?.providers)
    ? appMetadata.providers.filter((p): p is string => typeof p === "string")
    : typeof appMetadata?.provider === "string"
      ? [appMetadata.provider]
      : [];

  return {
    id: user.id,
    isGuest: user.is_anonymous === true,
    phone: user.phone ?? null,
    email: user.email ?? null,
    fullName,
    providers,
  };
});

import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { readSupabaseConfig } from "@/lib/supabase/config";

/**
 * Refreshes the Supabase session on every request and writes the rotated
 * cookies back onto the response. Without this, tokens expire mid-visit and
 * patients are logged out at random.
 *
 * This is an optimistic pass only. It never decides who may read a record —
 * that is Row Level Security plus a server-side permission check.
 */
export async function proxy(request: NextRequest) {
  const response = NextResponse.next({ request });

  const config = readSupabaseConfig();
  if (!config) return response;

  const supabase = createServerClient(config.url, config.publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // Touching the user is what triggers the refresh; the result is not used here.
  await supabase.auth.getUser();

  return response;
}

export const config = {
  matcher: [
    // Everything except static assets and image optimisation.
    "/((?!_next/static|_next/image|landing/|favicon.ico|icon.svg|icon-maskable.svg|manifest.webmanifest).*)",
  ],
};

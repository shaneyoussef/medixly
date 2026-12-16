import { createClient } from "@supabase/supabase-js";
import { readSupabaseConfig } from "@/lib/supabase/config";
import { clinicDaysToIcs, type CalendarFeed } from "@/lib/vaccine/ics";

export const dynamic = "force-dynamic";

/**
 * The pharmacy's private calendar subscription. The token in the address is
 * the permission; the database checks it (only its hash is stored) and
 * returns the clinic days. No session and no server secret are involved.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const clean = token.replace(/\.ics$/, "");
  const config = readSupabaseConfig();
  if (!config || !/^[0-9a-f]{64}$/.test(clean)) return notFound();

  const client = createClient(config.url, config.publishableKey, { auth: { persistSession: false } });
  const { data, error } = await client.rpc("vaccine_calendar_events", { p_token: clean });
  if (error || !data) return notFound();

  return new Response(clinicDaysToIcs(data as CalendarFeed, new Date()), {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex",
    },
  });
}

function notFound() {
  return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
}

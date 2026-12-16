import { createClient } from "@supabase/supabase-js";
import { readSupabaseConfig } from "@/lib/supabase/config";
import { parseFeedback } from "@/lib/feedback/validate";

/**
 * Feedback from the website's "We listen" form.
 *
 * Nothing about the visitor is stored with the note except the reply email
 * they choose to give.
 * When the account service is not connected this says so plainly — it never
 * pretends a note was sent.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid" }, { status: 400 });
  }

  const parsed = parseFeedback(body);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });

  const config = readSupabaseConfig();
  if (!config) return Response.json({ error: "not_connected" }, { status: 503 });

  const supabase = createClient(config.url, config.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { error } = await supabase.rpc("submit_site_feedback", { p_message: parsed.message, p_reply_email: parsed.email });
  if (error) {
    console.error("feedback failed", error.code);
    return Response.json({ error: "failed" }, { status: 502 });
  }
  return Response.json({ ok: true }, { status: 201 });
}

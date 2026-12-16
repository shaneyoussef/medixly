import { z } from "zod";

/** The same limits the database enforces in submit_site_feedback(). */
export const FEEDBACK_MAX = 2000;
export const EMAIL_MAX = 254;

const feedbackSchema = z.object({
  message: z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().min(1, "empty").max(FEEDBACK_MAX, "too_long")),
  // Optional "Email, if you'd like a reply". Blank means no reply wanted.
  email: z
    .string()
    .optional()
    .transform((value) => value?.trim() || null)
    .pipe(z.string().max(EMAIL_MAX, "email").regex(/^[^@\s]+@[^@\s]+$/, "email").nullable()),
});

export type FeedbackParse =
  | { ok: true; message: string; email: string | null }
  | { ok: false; error: "empty" | "too_long" | "email" | "invalid" };

export function parseFeedback(body: unknown): FeedbackParse {
  const result = feedbackSchema.safeParse(body);
  if (result.success) return { ok: true, message: result.data.message, email: result.data.email };
  const code = result.error.issues[0]?.message;
  return { ok: false, error: code === "empty" || code === "too_long" || code === "email" ? code : "invalid" };
}

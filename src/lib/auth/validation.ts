import { z } from "zod";

/**
 * Turns what a patient actually types into E.164, which is what Supabase Auth
 * and the database both expect.
 *
 * Ontario first, so a bare 10-digit number is treated as Canadian (+1). An
 * explicit + is always respected so international numbers still work.
 */
export function normalizePhone(input: string): string | null {
  const trimmed = input.trim();
  if (trimmed.length === 0) return null;

  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 0) return null;

  if (hasPlus) {
    return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null;
  }
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

const phoneField = z
  .string()
  .trim()
  .min(1, { error: "Enter your mobile number." })
  .transform((value, ctx) => {
    const normalized = normalizePhone(value);
    if (!normalized) {
      ctx.addIssue({
        code: "custom",
        message: "Enter a valid mobile number, for example 613 555 0100.",
      });
      return z.NEVER;
    }
    return normalized;
  });

/**
 * There are no passwords anywhere in Medixly. A patient proves who they are by
 * receiving a code on the number the pharmacy already knows, so both steps of
 * every identity flow — signing in, signing up, and a guest claiming their
 * requests — use exactly these two schemas.
 */
export const phoneStepSchema = z.object({ phone: phoneField });

export const codeStepSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, { error: "Enter the 6-digit code from your text message." }),
});

// ---------------------------------------------------------------------------
// One field, either channel: email or mobile number.
// ---------------------------------------------------------------------------

export type IdentifierChannel = "email" | "phone";

export interface Identifier {
  readonly channel: IdentifierChannel;
  /** Canonical form: E.164 for a phone, lowercase for an email. */
  readonly value: string;
}

/**
 * Splits what the patient typed into a channel and a canonical value. An "@"
 * means email; anything else is treated as a phone number.
 */
export function parseIdentifier(input: string): Identifier | null {
  const trimmed = input.trim();
  if (trimmed.length === 0) return null;

  if (trimmed.includes("@")) {
    const parsed = z.email().safeParse(trimmed.toLowerCase());
    return parsed.success ? { channel: "email", value: parsed.data } : null;
  }

  const phone = normalizePhone(trimmed);
  return phone ? { channel: "phone", value: phone } : null;
}

const identifierField = z
  .string()
  .trim()
  .min(1, { error: "Enter your email or mobile number." })
  .transform((value, ctx) => {
    const parsed = parseIdentifier(value);
    if (!parsed) {
      ctx.addIssue({
        code: "custom",
        message: "Enter a valid email address or mobile number, for example 613 555 0100.",
      });
      return z.NEVER;
    }
    return parsed;
  });

export const identifierStepSchema = z.object({ identifier: identifierField });

export type IdentifierStepInput = z.infer<typeof identifierStepSchema>;

/** Full name at profile completion: present, human-length. */
export const fullNameField = z
  .string()
  .trim()
  .min(1, { error: "Enter your full name." })
  .max(200, { error: "That name is too long." });

/** Street address kept on the patient's profile for delivery. */
export const addressField = z
  .string()
  .trim()
  .min(1, { error: "Enter your address." })
  .max(300, { error: "That address is too long." })
  .transform((value) => value.replace(/\s+/g, " "));

/** Date of birth at profile completion (YYYY-MM-DD): a real date, not in the future, under 120 years ago. */
export const dateOfBirthField = z
  .string()
  .trim()
  .min(1, { error: "Enter your date of birth." })
  .refine((value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)), {
    error: "Enter a valid date of birth.",
  })
  .refine(
    (value) => {
      const today = new Date().toISOString().slice(0, 10);
      const oldest = `${Number(today.slice(0, 4)) - 120}${today.slice(4)}`;
      return value <= today && value >= oldest;
    },
    { error: "Enter a valid date of birth." },
  );

/** Email collected at profile completion, canonicalised to lowercase. */
export const emailField = z
  .string()
  .trim()
  .min(1, { error: "Enter your email address." })
  .refine((value) => z.email().safeParse(value).success, {
    error: "Enter a valid email address.",
  })
  .transform((value) => value.toLowerCase());

export type PhoneStepInput = z.infer<typeof phoneStepSchema>;
export type CodeStepInput = z.infer<typeof codeStepSchema>;

/** Field errors keyed by input name, plus one form-level message. */
export interface AuthFormState {
  readonly fieldErrors?: Readonly<Record<string, string[]>>;
  readonly formError?: string;
  readonly notice?: string;
}

/** A server action driving one of the identity forms. */
export type AuthAction = (
  previous: AuthFormState | undefined,
  formData: FormData,
) => Promise<AuthFormState>;

export function toFieldErrors(error: z.ZodError): Record<string, string[]> {
  const flattened: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".") || "form";
    (flattened[key] ??= []).push(issue.message);
  }
  return flattened;
}

/**
 * Only same-origin paths may be used as a post-sign-in destination, so a
 * crafted link cannot bounce a signed-in patient to another site.
 */
export function safeRedirectPath(value: string | null | undefined): string {
  if (!value) return "/chat";
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/chat";
  return value;
}

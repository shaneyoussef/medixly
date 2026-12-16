"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  codeStepSchema,
  addressField,
  dateOfBirthField,
  emailField,
  fullNameField,
  identifierStepSchema,
  phoneStepSchema,
  safeRedirectPath,
  toFieldErrors,
  type AuthFormState,
  type Identifier,
} from "@/lib/auth/validation";
import {
  clearPendingPhone,
  readPendingPhone,
  rememberPendingPhone,
} from "@/lib/auth/pendingPhone";
import { getViewer } from "@/lib/auth/session";
import { maskEmail, maskPhone } from "@/lib/auth/format";
import { writeAuditEvent } from "@/lib/audit/log";
import { strings } from "@/lib/i18n/strings";

const NOT_CONFIGURED: AuthFormState = { formError: strings.auth.notConnected };
const NO_SMS: AuthFormState = { formError: strings.auth.smsNotConfigured };

/**
 * Supabase's messages are not written for patients. Only the cases a patient
 * can act on are translated; anything else is passed through unchanged so a
 * real configuration problem stays visible instead of being hidden behind a
 * friendly guess.
 */
function describeAuthError(message: string): string {
  const normalized = message.toLowerCase();
  if (normalized.includes("rate limit") || normalized.includes("too many")) {
    return strings.auth.errorTooMany;
  }
  if (
    normalized.includes("expired") ||
    normalized.includes("invalid otp") ||
    normalized.includes("token has expired") ||
    normalized.includes("invalid token")
  ) {
    return strings.auth.errorBadCode;
  }
  if (normalized.includes("anonymous sign-ins are disabled")) {
    return strings.auth.errorGuestDisabled;
  }
  if (normalized.includes("provider is not enabled")) return strings.auth.errorProviderDisabled;
  return message;
}

function isProviderProblem(message: string): boolean {
  const normalized = message.toLowerCase();
  return (
    normalized.includes("phone provider") ||
    normalized.includes("unsupported phone provider") ||
    normalized.includes("sms") ||
    normalized.includes("not enabled")
  );
}

/** Stable categories for the audit trail, so events can be counted and alerted on. */
function auditReasonFor(message: string): string {
  const normalized = message.toLowerCase();
  if (normalized.includes("rate limit") || normalized.includes("too many")) return "rate_limited";
  if (
    normalized.includes("expired") ||
    normalized.includes("invalid otp") ||
    normalized.includes("invalid token")
  ) {
    return "invalid_code";
  }
  if (isProviderProblem(message)) return "provider_problem";
  return "other";
}

/** The masked identifier that goes into the audit trail — never the full value. */
function maskIdentifier(identifier: Identifier): string {
  return identifier.channel === "phone" ? maskPhone(identifier.value) : maskEmail(identifier.value);
}

// ---------------------------------------------------------------------------
// Signing in — which is also signing up. There is no separate account to
// create: the first code an email or number receives creates it. The screen
// behaves identically either way, so it cannot reveal who is a patient here;
// new and returning patients only diverge after the code is proven.
// ---------------------------------------------------------------------------

export async function requestSignInCodeAction(
  _previous: AuthFormState | undefined,
  formData: FormData,
): Promise<AuthFormState> {
  // Validate first: the patient gets a useful field error even when the
  // account service is unavailable, and nothing invalid is sent anywhere.
  const parsed = identifierStepSchema.safeParse({ identifier: formData.get("identifier") });
  if (!parsed.success) return { fieldErrors: toFieldErrors(parsed.error) };

  if (!isSupabaseConfigured()) return NOT_CONFIGURED;

  const supabase = await createSupabaseServerClient();
  if (!supabase) return NOT_CONFIGURED;

  const identifier = parsed.data.identifier;

  // Email sign-in is a magic link, not a code: custom email templates (which
  // a {{ .Token }} code would need) require a custom SMTP provider. The link
  // lands on /auth/callback, same as Google. Phone stays a texted code.
  let emailRedirectTo: string | undefined;
  if (identifier.channel === "email") {
    const requestHeaders = await headers();
    const origin =
      process.env.NEXT_PUBLIC_APP_URL ??
      `${requestHeaders.get("x-forwarded-proto") ?? "http"}://${requestHeaders.get("host") ?? "localhost:3000"}`;
    const next = safeRedirectPath(formData.get("next")?.toString());
    emailRedirectTo = `${origin}/auth/callback?next=${encodeURIComponent(next)}`;
  }

  // An address nobody has used before becomes an account on first sign-in.
  const { error } = await supabase.auth.signInWithOtp(
    identifier.channel === "phone"
      ? { phone: identifier.value, options: { shouldCreateUser: true } }
      : {
          email: identifier.value,
          options: { shouldCreateUser: true, emailRedirectTo },
        },
  );
  if (error) {
    // No account exists yet, so the masked identifier is the only useful
    // pointer for spotting one being hammered. Never the full value.
    await writeAuditEvent({
      actorRole: "anonymous",
      action: "auth.sign_in_code_failed",
      subjectTable: "auth.users",
      detail: {
        identifier: maskIdentifier(identifier),
        channel: identifier.channel,
        reason: auditReasonFor(error.message),
      },
    });
    if (identifier.channel === "phone" && isProviderProblem(error.message)) return NO_SMS;
    return { formError: describeAuthError(error.message) };
  }

  await writeAuditEvent({
    actorRole: "anonymous",
    action: "auth.sign_in_code_requested",
    subjectTable: "auth.users",
    detail: { identifier: maskIdentifier(identifier), channel: identifier.channel },
  });
  await rememberPendingPhone("signin", identifier);
  redirect(`/sign-in/code?next=${encodeURIComponent(safeRedirectPath(formData.get("next")?.toString()))}`);
}

export async function verifySignInCodeAction(
  _previous: AuthFormState | undefined,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = codeStepSchema.safeParse({ code: formData.get("code") });
  if (!parsed.success) return { fieldErrors: toFieldErrors(parsed.error) };

  if (!isSupabaseConfigured()) return NOT_CONFIGURED;

  const pending = await readPendingPhone("signin");
  if (!pending) return { formError: strings.auth.sessionMissing };

  const supabase = await createSupabaseServerClient();
  if (!supabase) return NOT_CONFIGURED;

  const { data, error } = await supabase.auth.verifyOtp(
    pending.channel === "phone"
      ? { phone: pending.value, token: parsed.data.code, type: "sms" }
      : { email: pending.value, token: parsed.data.code, type: "email" },
  );
  if (error) {
    await writeAuditEvent({
      actorRole: "anonymous",
      action: "auth.sign_in_failed",
      subjectTable: "auth.users",
      detail: {
        identifier: maskIdentifier(pending),
        channel: pending.channel,
        reason: auditReasonFor(error.message),
      },
    });
    return { formError: describeAuthError(error.message) };
  }

  await writeAuditEvent({
    actorUserId: data.user?.id,
    actorRole: data.user?.is_anonymous ? "guest" : "patient",
    action: "auth.sign_in_completed",
    subjectTable: "auth.users",
    subjectId: data.user?.id ?? null,
    detail: { channel: pending.channel },
  });
  await clearPendingPhone("signin");

  const next = safeRedirectPath(formData.get("next")?.toString());
  if (data.user && (await profileNeedsCompletion(supabase, data.user.id, data.user.phone, data.user.email))) {
    redirect(`/sign-in/complete?next=${encodeURIComponent(next)}`);
  }
  redirect(next);
}

/**
 * A profile is complete when it has a name, an address, and both ways to
 * reach the patient. Anything missing is collected after the first proven
 * sign-in — never before, so the sign-in screen itself stays one field.
 */
async function profileNeedsCompletion(
  supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>,
  userId: string,
  phone: string | null | undefined,
  email: string | null | undefined,
): Promise<boolean> {
  if (!phone || !email) return true;
  const { data, error } = await supabase
    .from("patient_profile")
    .select("full_name, delivery_address")
    .eq("id", userId)
    .maybeSingle();
  if (error || !data) {
    const nameOnly = await supabase.from("patient_profile").select("full_name").eq("id", userId).maybeSingle();
    return !nameOnly.data?.full_name;
  }
  const address = typeof data.delivery_address === "string" ? data.delivery_address.trim() : "";
  return !data.full_name || address.length === 0;
}

export async function restartSignInAction(): Promise<void> {
  await clearPendingPhone("signin");
  redirect("/sign-in");
}

// ---------------------------------------------------------------------------
// Guests
// ---------------------------------------------------------------------------

/**
 * A guest is a real anonymous Supabase user, so every row they create is still
 * owned by an identity and protected by the same policies. It is not an
 * unauthenticated side door.
 */
export async function continueAsGuestAction(
  _previous: AuthFormState | undefined,
  formData: FormData,
): Promise<AuthFormState> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;

  const supabase = await createSupabaseServerClient();
  if (!supabase) return NOT_CONFIGURED;

  const { data, error } = await supabase.auth.signInAnonymously();
  if (error) return { formError: describeAuthError(error.message) };

  await writeAuditEvent({
    actorUserId: data.user?.id,
    actorRole: "guest",
    action: "auth.guest_session_created",
    subjectTable: "auth.users",
    subjectId: data.user?.id ?? null,
  });
  redirect(safeRedirectPath(formData.get("next")?.toString()));
}

/**
 * Turns a guest session into a real account.
 *
 * The guest's anonymous user becomes the permanent user, so their existing
 * requests carry over because the owner never changes. Nothing is matched on
 * name, date of birth or device — the only link is a mobile number the person
 * proves they control by entering a texted code.
 */
export async function startGuestUpgradeAction(
  _previous: AuthFormState | undefined,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = phoneStepSchema.safeParse({ phone: formData.get("phone") });
  if (!parsed.success) return { fieldErrors: toFieldErrors(parsed.error) };

  if (!isSupabaseConfigured()) return NOT_CONFIGURED;

  const viewer = await getViewer();
  if (!viewer) redirect("/sign-in");
  if (!viewer.isGuest) return { formError: strings.upgrade.notGuest };

  const supabase = await createSupabaseServerClient();
  if (!supabase) return NOT_CONFIGURED;

  const { error } = await supabase.auth.updateUser({ phone: parsed.data.phone });
  if (error) {
    const normalized = error.message.toLowerCase();
    if (normalized.includes("already") && normalized.includes("registered")) {
      // Never merge into an account that already exists: that would hand one
      // person another person's records on the strength of a typed number.
      await writeAuditEvent({
        actorUserId: viewer.id,
        actorRole: "guest",
        action: "auth.upgrade_rejected_number_taken",
        subjectTable: "auth.users",
        subjectId: viewer.id,
        detail: { phone: maskPhone(parsed.data.phone) },
      });
      return { formError: strings.upgrade.numberTaken };
    }
    if (isProviderProblem(error.message)) return NO_SMS;
    return { formError: describeAuthError(error.message) };
  }

  await writeAuditEvent({
    actorUserId: viewer.id,
    actorRole: "guest",
    action: "auth.upgrade_code_sent",
    subjectTable: "auth.users",
    subjectId: viewer.id,
    detail: { phone: maskPhone(parsed.data.phone) },
  });
  await rememberPendingPhone("upgrade", { channel: "phone", value: parsed.data.phone });
  const next = formData.get("next")?.toString();
  redirect(next ? `/account/upgrade/verify?next=${encodeURIComponent(safeRedirectPath(next))}` : "/account/upgrade/verify");
}

export async function completeGuestUpgradeAction(
  _previous: AuthFormState | undefined,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = codeStepSchema.safeParse({ code: formData.get("code") });
  if (!parsed.success) return { fieldErrors: toFieldErrors(parsed.error) };

  if (!isSupabaseConfigured()) return NOT_CONFIGURED;

  const pending = await readPendingPhone("upgrade");
  if (!pending || pending.channel !== "phone") return { formError: strings.auth.sessionMissing };

  const supabase = await createSupabaseServerClient();
  if (!supabase) return NOT_CONFIGURED;

  // The number is only attached once the code proves the person holds it.
  const { data, error } = await supabase.auth.verifyOtp({
    phone: pending.value,
    token: parsed.data.code,
    type: "phone_change",
  });
  if (error) {
    await writeAuditEvent({
      actorRole: "guest",
      action: "auth.upgrade_failed",
      subjectTable: "auth.users",
      detail: { phone: maskPhone(pending.value), reason: auditReasonFor(error.message) },
    });
    return { formError: describeAuthError(error.message) };
  }

  await writeAuditEvent({
    actorUserId: data.user?.id,
    actorRole: "patient",
    action: "auth.upgrade_completed",
    subjectTable: "auth.users",
    subjectId: data.user?.id ?? null,
    detail: { phone: maskPhone(pending.value) },
  });
  await clearPendingPhone("upgrade");
  // Sent here from a card (e.g. a vaccine booking): finish the profile, then go back to it.
  const next = formData.get("next")?.toString();
  redirect(next ? `/sign-in/complete?next=${encodeURIComponent(safeRedirectPath(next))}` : "/account");
}

export async function restartGuestUpgradeAction(): Promise<void> {
  await clearPendingPhone("upgrade");
  redirect("/account/upgrade");
}

// ---------------------------------------------------------------------------
// Finishing a new profile: a name, and whichever channel the account lacks.
// Runs only after a proven sign-in — the sign-in screen itself stays one field.
// ---------------------------------------------------------------------------

export async function completeProfileAction(
  _previous: AuthFormState | undefined,
  formData: FormData,
): Promise<AuthFormState> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;

  const viewer = await getViewer();
  if (!viewer) redirect("/sign-in");
  if (viewer.isGuest) redirect("/account/upgrade");

  const next = safeRedirectPath(formData.get("next")?.toString());
  const fieldErrors: Record<string, string[]> = {};

  const nameResult = fullNameField.safeParse(formData.get("fullName"));
  if (!nameResult.success) {
    fieldErrors.fullName = nameResult.error.issues.map((issue) => issue.message);
  }

  // The form shows exactly the channel the account is missing.
  let phone: string | null = null;
  let email: string | null = null;
  if (!viewer.phone) {
    const parsed = phoneStepSchema.safeParse({ phone: formData.get("phone") });
    if (!parsed.success) Object.assign(fieldErrors, toFieldErrors(parsed.error));
    else phone = parsed.data.phone;
  }
  if (!viewer.email) {
    const parsed = emailField.safeParse(formData.get("email"));
    if (!parsed.success) fieldErrors.email = parsed.error.issues.map((issue) => issue.message);
    else email = parsed.data;
  }

  let dateOfBirth: string | null = null;
  if (formData.has("dateOfBirth")) {
    const parsed = dateOfBirthField.safeParse(formData.get("dateOfBirth"));
    if (!parsed.success) fieldErrors.dateOfBirth = parsed.error.issues.map((issue) => issue.message);
    else dateOfBirth = parsed.data;
  }

  let address: string | null = null;
  if (formData.has("address")) {
    const parsed = addressField.safeParse(formData.get("address"));
    if (!parsed.success) fieldErrors.address = parsed.error.issues.map((issue) => issue.message);
    else address = parsed.data;
  }
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };

  const supabase = await createSupabaseServerClient();
  if (!supabase) return NOT_CONFIGURED;

  if (nameResult.success) {
    const profileUpdate: { full_name: string; delivery_address?: string; date_of_birth?: string } = {
      full_name: nameResult.data,
    };
    if (address) profileUpdate.delivery_address = address;
    if (dateOfBirth) profileUpdate.date_of_birth = dateOfBirth;
    const { error } = await supabase.from("patient_profile").update(profileUpdate).eq("id", viewer.id);
    if (error) return { formError: error.message };
  }

  // Attaching a phone means proving it: a code goes to the number now.
  if (phone) {
    const { error } = await supabase.auth.updateUser({ phone });
    if (error) {
      const normalized = error.message.toLowerCase();
      if (normalized.includes("already") && normalized.includes("registered")) {
        // Never merge into an existing account on the strength of a typed number.
        return { fieldErrors: { phone: [strings.complete.numberTaken] } };
      }
      if (isProviderProblem(error.message)) return NO_SMS;
      return { formError: describeAuthError(error.message) };
    }
    await writeAuditEvent({
      actorUserId: viewer.id,
      actorRole: "patient",
      action: "auth.phone_attach_started",
      subjectTable: "auth.users",
      subjectId: viewer.id,
      detail: { phone: maskPhone(phone) },
    });
    await rememberPendingPhone("attach", { channel: "phone", value: phone });
    redirect(`/sign-in/complete/verify?next=${encodeURIComponent(next)}`);
  }

  // Attaching an email is lazy by design: Supabase emails a confirmation link
  // and the address attaches when the patient clicks it, whenever that happens.
  if (email) {
    const { error } = await supabase.auth.updateUser({ email });
    if (error) return { formError: describeAuthError(error.message) };
    await writeAuditEvent({
      actorUserId: viewer.id,
      actorRole: "patient",
      action: "auth.email_attach_started",
      subjectTable: "auth.users",
      subjectId: viewer.id,
      detail: { email: maskEmail(email) },
    });
  }

  await writeAuditEvent({
    actorUserId: viewer.id,
    actorRole: "patient",
    action: "auth.profile_completed",
    subjectTable: "patient_profile",
    subjectId: viewer.id,
    detail: { addedEmail: email !== null },
  });
  redirect(next);
}

export async function completePhoneAttachAction(
  _previous: AuthFormState | undefined,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = codeStepSchema.safeParse({ code: formData.get("code") });
  if (!parsed.success) return { fieldErrors: toFieldErrors(parsed.error) };

  if (!isSupabaseConfigured()) return NOT_CONFIGURED;

  const viewer = await getViewer();
  if (!viewer) redirect("/sign-in");

  const pending = await readPendingPhone("attach");
  if (!pending || pending.channel !== "phone") return { formError: strings.auth.sessionMissing };

  const supabase = await createSupabaseServerClient();
  if (!supabase) return NOT_CONFIGURED;

  const { error } = await supabase.auth.verifyOtp({
    phone: pending.value,
    token: parsed.data.code,
    type: "phone_change",
  });
  if (error) {
    await writeAuditEvent({
      actorUserId: viewer.id,
      actorRole: "patient",
      action: "auth.phone_attach_failed",
      subjectTable: "auth.users",
      subjectId: viewer.id,
      detail: { phone: maskPhone(pending.value), reason: auditReasonFor(error.message) },
    });
    return { formError: describeAuthError(error.message) };
  }

  await writeAuditEvent({
    actorUserId: viewer.id,
    actorRole: "patient",
    action: "auth.phone_attach_completed",
    subjectTable: "auth.users",
    subjectId: viewer.id,
    detail: { phone: maskPhone(pending.value) },
  });
  await clearPendingPhone("attach");
  redirect(safeRedirectPath(formData.get("next")?.toString()));
}

export async function restartPhoneAttachAction(): Promise<void> {
  await clearPendingPhone("attach");
  redirect("/sign-in/complete");
}

export async function skipProfileCompletionAction(formData: FormData): Promise<void> {
  redirect(safeRedirectPath(formData.get("next")?.toString()));
}

// ---------------------------------------------------------------------------
// Passkeys. The WebAuthn ceremony runs entirely in the browser; this action
// runs right after, so the audit trail sees the sign-in and an unfinished
// profile still routes to the completion step.
// ---------------------------------------------------------------------------

export async function recordPasskeySignInAction(formData: FormData): Promise<void> {
  const next = safeRedirectPath(formData.get("next")?.toString());

  const viewer = await getViewer();
  if (!viewer) redirect("/sign-in");

  await writeAuditEvent({
    actorUserId: viewer.id,
    actorRole: viewer.isGuest ? "guest" : "patient",
    action: "auth.passkey_sign_in_completed",
    subjectTable: "auth.users",
    subjectId: viewer.id,
  });

  if (!viewer.isGuest) {
    const supabase = await createSupabaseServerClient();
    if (
      supabase &&
      (await profileNeedsCompletion(supabase, viewer.id, viewer.phone, viewer.email))
    ) {
      redirect(`/sign-in/complete?next=${encodeURIComponent(next)}`);
    }
  }
  redirect(next);
}

// ---------------------------------------------------------------------------
// Google, and leaving
// ---------------------------------------------------------------------------

export async function signOutAction(): Promise<void> {
  // Capture who this was before the session disappears.
  const viewer = await getViewer();
  const supabase = await createSupabaseServerClient();
  if (supabase) await supabase.auth.signOut();
  if (viewer) {
    await writeAuditEvent({
      actorUserId: viewer.id,
      actorRole: viewer.isGuest ? "guest" : "patient",
      action: "auth.signed_out",
      subjectTable: "auth.users",
      subjectId: viewer.id,
    });
  }
  redirect("/chat");
}

export async function signInWithProviderAction(
  _previous: AuthFormState | undefined,
  formData: FormData,
): Promise<AuthFormState> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;

  const provider = formData.get("provider")?.toString();
  if (provider !== "google") {
    return { formError: strings.auth.errorProviderUnknown };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) return NOT_CONFIGURED;

  const requestHeaders = await headers();
  const origin =
    process.env.NEXT_PUBLIC_APP_URL ??
    `${requestHeaders.get("x-forwarded-proto") ?? "http"}://${requestHeaders.get("host") ?? "localhost:3000"}`;
  const next = safeRedirectPath(formData.get("next")?.toString());

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}` },
  });
  if (error) return { formError: describeAuthError(error.message) };
  if (!data.url) return { formError: strings.auth.errorProviderDisabled };

  await writeAuditEvent({
    actorRole: "anonymous",
    action: "auth.oauth_started",
    subjectTable: "auth.users",
    detail: { provider },
  });
  redirect(data.url);
}

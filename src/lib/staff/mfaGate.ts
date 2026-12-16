/**
 * Where a staff member should be sent, given the state of their second factor.
 *
 * Pure, so the rule can be tested directly rather than inferred from redirects.
 * The policy is deliberately strict: a pharmacist can see every patient in the
 * pharmacy, so a second factor is required, not offered.
 */
export type MfaGate = "allow" | "enrol" | "challenge";

export interface MfaState {
  /** At least one authenticator app has been set up and confirmed. */
  readonly hasVerifiedFactor: boolean;
  /** From Supabase: 'aal1' after a normal sign-in, 'aal2' after a second factor. */
  readonly currentLevel: string | null;
  /** The labelled demo has no account service behind it. */
  readonly isDemo: boolean;
}

export function mfaGate(state: MfaState): MfaGate {
  // The demo has no real session to strengthen; it is walled off from real
  // data by having none, and it says so on every screen.
  if (state.isDemo) return "allow";

  if (!state.hasVerifiedFactor) return "enrol";
  return state.currentLevel === "aal2" ? "allow" : "challenge";
}

export const MFA_ENROL_PATH = "/staff/security";
export const MFA_CHALLENGE_PATH = "/staff/verify";

export function mfaRedirectPath(gate: MfaGate): string | null {
  if (gate === "enrol") return MFA_ENROL_PATH;
  if (gate === "challenge") return MFA_CHALLENGE_PATH;
  return null;
}

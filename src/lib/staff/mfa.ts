import "server-only";

import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { MfaState } from "./mfaGate";
import type { StaffMember } from "./access";

export interface StaffFactor {
  readonly id: string;
  readonly friendlyName: string;
  readonly status: string;
}

/**
 * Reads the second-factor state for the signed-in staff member.
 *
 * Both values come from Supabase rather than from anything the browser sent:
 * the list of factors, and the assurance level encoded in the verified access
 * token.
 */
export const readMfaState = cache(async (member: StaffMember): Promise<MfaState & { factors: StaffFactor[] }> => {
  if (!isSupabaseConfigured() || member.isDemo) {
    return { hasVerifiedFactor: false, currentLevel: null, isDemo: true, factors: [] };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { hasVerifiedFactor: false, currentLevel: null, isDemo: false, factors: [] };
  }

  const [{ data: factorData }, { data: aal }] = await Promise.all([
    supabase.auth.mfa.listFactors(),
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
  ]);

  const factors: StaffFactor[] = (factorData?.totp ?? []).map((factor) => ({
    id: factor.id,
    friendlyName: factor.friendly_name ?? "Authenticator app",
    status: factor.status,
  }));

  return {
    hasVerifiedFactor: factors.some((factor) => factor.status === "verified"),
    currentLevel: aal?.currentLevel ?? null,
    isDemo: false,
    factors,
  };
});

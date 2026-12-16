import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getViewer } from "@/lib/auth/session";

export type StaffRole = "pharmacist" | "technician" | "config_admin";

export interface StaffMember {
  readonly userId: string;
  readonly organizationId: string;
  readonly role: StaffRole;
  readonly displayName: string;
  /** True when this is the labelled demo, not a real membership. */
  readonly isDemo: boolean;
}

/** Clinical roles may open patient records; configuration admins may not. */
export function isClinicalRole(role: StaffRole): boolean {
  return role === "pharmacist" || role === "technician";
}

const DEMO_MEMBER: StaffMember = {
  userId: "staff_demo_1",
  organizationId: "org_demo",
  role: "pharmacist",
  displayName: "Sara Demo",
  isDemo: true,
};

/**
 * Who is looking at the dashboard.
 *
 * With Supabase connected this is the real membership row, read under Row
 * Level Security, and anyone without one is turned away. With no Supabase
 * configured at all there is nobody to authenticate, so the dashboard runs as
 * a clearly labelled demo — a state that cannot occur in production, where
 * Supabase is always configured.
 */
export const getStaffMember = cache(async (): Promise<StaffMember | null> => {
  if (!isSupabaseConfigured()) return DEMO_MEMBER;

  const viewer = await getViewer();
  if (!viewer || viewer.isGuest) return null;

  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("staff_membership")
    .select("user_id, organization_id, role, display_name")
    .eq("user_id", viewer.id)
    .eq("is_active", true)
    .maybeSingle();

  if (error || !data) return null;

  return {
    userId: data.user_id as string,
    organizationId: data.organization_id as string,
    role: data.role as StaffRole,
    displayName: data.display_name as string,
    isDemo: false,
  };
});

/**
 * Signed in and on staff — but says nothing about the second factor.
 * Only the two second-factor screens themselves may use this.
 */
export async function requireStaffSession(): Promise<StaffMember> {
  const member = await getStaffMember();
  if (!member) redirect("/sign-in?next=%2Fstaff");
  return member;
}

/**
 * Every dashboard page starts here: on staff, and past the second factor.
 *
 * A patient sees the sign-in screen, not a hint that a dashboard exists.
 * A staff member without a second factor is sent to set one up; one who has
 * not used it yet this session is sent to enter a code, rather than being
 * shown an error they cannot act on.
 */
export async function requireStaff(): Promise<StaffMember> {
  const member = await requireStaffSession();

  const { readMfaState } = await import("./mfa");
  const { mfaGate, mfaRedirectPath } = await import("./mfaGate");
  const destination = mfaRedirectPath(mfaGate(await readMfaState(member)));
  if (destination) redirect(destination);

  return member;
}

/** For pages that show patient records. Configuration admins are refused. */
export async function requireClinicalStaff(): Promise<StaffMember> {
  const member = await requireStaff();
  if (!isClinicalRole(member.role)) redirect("/staff/settings");
  return member;
}

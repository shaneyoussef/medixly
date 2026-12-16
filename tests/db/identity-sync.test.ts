import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAuthUser, createTestDb, type TestDb } from "./harness";

/**
 * Migration 0005: the profile mirrors the auth record after creation, the
 * database itself records identity changes, and a permanent account cannot
 * change its own sign-in number through the bare auth API.
 */
let ctx: TestDb;

beforeAll(async () => {
  ctx = await createTestDb();
  await ctx.db.query(`insert into public.organization (name) values ('Old Park Pharmacy')`);
});

afterAll(async () => {
  await ctx.close();
});

async function profileOf(id: string) {
  const rows = await ctx.db.query<{
    is_guest: boolean;
    phone_e164: string | null;
    email: string | null;
    phone_verified_at: string | null;
    email_verified_at: string | null;
    updated_at: string;
  }>(
    `select is_guest, phone_e164, email, phone_verified_at, email_verified_at, updated_at
       from public.patient_profile where id = $1`,
    [id],
  );
  return rows.rows[0];
}

async function auditRowsFor(id: string) {
  const rows = await ctx.db.query<{
    action: string;
    actor_role: string;
    actor_user_id: string | null;
    organization_id: string | null;
    detail: Record<string, string | null>;
  }>(
    `select action, actor_role, actor_user_id, organization_id, detail
       from public.audit_event where subject_id = $1 order by id`,
    [id],
  );
  return rows.rows;
}

describe("profile stays in step with the auth record", () => {
  it("stamps a phone sign-up verified only once the code is confirmed", async () => {
    const id = await createAuthUser(ctx.db, { phone: "+16135550200" });

    let profile = await profileOf(id);
    expect(profile.phone_e164).toBe("+16135550200");
    expect(profile.phone_verified_at).toBeNull();

    // verifyOtp succeeds: the auth service stamps phone_confirmed_at.
    await ctx.asAuthService(id, () =>
      ctx.db.query(`update auth.users set phone_confirmed_at = now() where id = $1`, [id]),
    );

    profile = await profileOf(id);
    expect(profile.phone_verified_at).not.toBeNull();
  });

  it("turns a guest into a permanent patient when the number is proven", async () => {
    const id = await createAuthUser(ctx.db, { anonymous: true });
    expect((await profileOf(id)).is_guest).toBe(true);

    // The upgrade flow: verifyOtp({ type: 'phone_change' }) attaches the
    // number, confirms it, and clears the anonymous flag in one update.
    await ctx.asAuthService(id, () =>
      ctx.db.query(
        `update auth.users
            set phone = '+16135550201', phone_confirmed_at = now(), is_anonymous = false
          where id = $1`,
        [id],
      ),
    );

    const profile = await profileOf(id);
    expect(profile.is_guest).toBe(false);
    expect(profile.phone_e164).toBe("+16135550201");
    expect(profile.phone_verified_at).not.toBeNull();
  });

  it("syncs an email change and stamps when it was confirmed", async () => {
    const id = await createAuthUser(ctx.db, { email: "before@example.test" });

    await ctx.asAuthService(id, () =>
      ctx.db.query(
        `update auth.users set email = 'after@example.test', email_confirmed_at = now() where id = $1`,
        [id],
      ),
    );

    const profile = await profileOf(id);
    expect(profile.email).toBe("after@example.test");
    expect(profile.email_verified_at).not.toBeNull();
  });

  it("does not rewrite the profile on an ordinary sign-in", async () => {
    const id = await createAuthUser(ctx.db, { phone: "+16135550202" });
    const before = await profileOf(id);

    // Supabase touches last_sign_in_at on every sign-in; the profile must not move.
    await ctx.asAuthService(id, () =>
      ctx.db.query(`update auth.users set last_sign_in_at = now() where id = $1`, [id]),
    );

    const after = await profileOf(id);
    expect(after.updated_at).toEqual(before.updated_at);
  });

  it("repairs a number the auth service stored without the leading plus", async () => {
    // Observed live: a configured test OTP number is stored as 16135550000,
    // which the E.164 check on phone_e164 would otherwise reject, failing the
    // whole sign-up. The trigger normalizes at the boundary.
    const id = await createAuthUser(ctx.db, { phone: "16135550000" });
    expect((await profileOf(id)).phone_e164).toBe("+16135550000");

    // Admin path (no user JWT): the guard stays out of the way, the sync fixes the value.
    await ctx.asAuthService(null, () =>
      ctx.db.query(`update auth.users set phone = '16135550001' where id = $1`, [id]),
    );
    expect((await profileOf(id)).phone_e164).toBe("+16135550001");
  });
});

describe("the database records identity changes itself", () => {
  it("records a guest upgrade with the actor and the organization", async () => {
    const id = await createAuthUser(ctx.db, { anonymous: true });
    await ctx.asAuthService(id, () =>
      ctx.db.query(
        `update auth.users
            set phone = '+16135550203', phone_confirmed_at = now(), is_anonymous = false
          where id = $1`,
        [id],
      ),
    );

    const rows = await auditRowsFor(id);
    const upgrade = rows.find((row) => row.action === "auth.guest_upgraded");
    expect(upgrade).toBeDefined();
    expect(upgrade?.actor_user_id).toBe(id);
    expect(upgrade?.actor_role).toBe("patient");
    expect(upgrade?.organization_id).not.toBeNull();
  });

  it("records a phone change with masked numbers, never the full number", async () => {
    const id = await createAuthUser(ctx.db, { phone: "+16135550204" });
    await ctx.asAuthService(null, () =>
      ctx.db.query(
        `update auth.users set phone = '+16135550998', phone_confirmed_at = now() where id = $1`,
        [id],
      ),
    );

    const rows = await auditRowsFor(id);
    const change = rows.find((row) => row.action === "auth.phone_changed");
    expect(change).toBeDefined();
    expect(change?.actor_role).toBe("system");
    expect(change?.detail.from).toBe("***0204");
    expect(change?.detail.to).toBe("***0998");
    expect(JSON.stringify(change?.detail)).not.toContain("613555");
  });

  it("records an email change with masked addresses", async () => {
    const id = await createAuthUser(ctx.db, { email: "first@example.test" });
    await ctx.asAuthService(id, () =>
      ctx.db.query(`update auth.users set email = 'second@example.test' where id = $1`, [id]),
    );

    const rows = await auditRowsFor(id);
    const change = rows.find((row) => row.action === "auth.email_changed");
    expect(change).toBeDefined();
    expect(change?.detail.from).toBe("***@example.test");
    expect(JSON.stringify(change?.detail)).not.toContain("first@");
  });
});

describe("the phone-takeover guard", () => {
  it("refuses a permanent account changing its own number through the API", async () => {
    const id = await createAuthUser(ctx.db, { phone: "+16135550205" });
    await ctx.asAuthService(id, () =>
      ctx.db.query(`update auth.users set phone_confirmed_at = now() where id = $1`, [id]),
    );

    await expect(
      ctx.asAuthService(id, () =>
        ctx.db.query(`update auth.users set phone = '+16135550997' where id = $1`, [id]),
      ),
    ).rejects.toThrow(/verified change flow/i);

    expect((await profileOf(id)).phone_e164).toBe("+16135550205");
  });

  it("lets the pharmacy change a number through the dashboard, the recovery path", async () => {
    const id = await createAuthUser(ctx.db, { phone: "+16135550206" });

    // No user JWT: this is the pharmacy acting through Supabase directly.
    await ctx.asAuthService(null, () =>
      ctx.db.query(
        `update auth.users set phone = '+16135550996', phone_confirmed_at = now() where id = $1`,
        [id],
      ),
    );

    expect((await profileOf(id)).phone_e164).toBe("+16135550996");
  });

  it("lets a guest prove their first number", async () => {
    const id = await createAuthUser(ctx.db, { anonymous: true });

    await ctx.asAuthService(id, () =>
      ctx.db.query(
        `update auth.users
            set phone = '+16135550207', phone_confirmed_at = now(), is_anonymous = false
          where id = $1`,
        [id],
      ),
    );

    expect((await profileOf(id)).phone_e164).toBe("+16135550207");
  });

  it("lets an account with no number attach its first one — the Google path", async () => {
    // An email-anchored account (e.g. Google sign-in) adding its first phone:
    // the account stays reachable by email, the change emails the patient,
    // and the audit trigger records it. Only CHANGING an existing number is
    // refused.
    const id = await createAuthUser(ctx.db, { email: "oauth@example.test" });

    await ctx.asAuthService(id, () =>
      ctx.db.query(
        `update auth.users set phone = '+16135550208', phone_confirmed_at = now() where id = $1`,
        [id],
      ),
    );

    const profile = await profileOf(id);
    expect(profile.phone_e164).toBe("+16135550208");
    expect(profile.phone_verified_at).not.toBeNull();

    const rows = await auditRowsFor(id);
    expect(rows.find((row) => row.action === "auth.phone_changed")?.actor_role).toBe("patient");
  });
});

describe("function grants", () => {
  it("keeps the new trigger functions away from every API role", async () => {
    const rows = await ctx.db.query<{
      anon_sync: boolean;
      auth_sync: boolean;
      anon_guard: boolean;
      auth_guard: boolean;
    }>(`
      select
        has_function_privilege('anon', 'public.sync_auth_user_profile()', 'execute') as anon_sync,
        has_function_privilege('authenticated', 'public.sync_auth_user_profile()', 'execute') as auth_sync,
        has_function_privilege('anon', 'public.guard_phone_change()', 'execute') as anon_guard,
        has_function_privilege('authenticated', 'public.guard_phone_change()', 'execute') as auth_guard
    `);
    expect(rows.rows[0]).toEqual({
      anon_sync: false,
      auth_sync: false,
      anon_guard: false,
      auth_guard: false,
    });
  });
});

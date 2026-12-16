import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";

/**
 * Runs the real migration files against an in-process Postgres so the Row
 * Level Security policies are executed, not merely read.
 *
 * Supabase supplies the `auth` schema, the `auth.uid()` helper and the anon /
 * authenticated / service_role roles. This shim reproduces exactly those
 * pieces — nothing else is faked, and the migration under test is the file
 * that will be applied to Supabase.
 */
const SUPABASE_SHIM = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin;

  create schema auth;

  create table auth.users (
    id                 uuid primary key default gen_random_uuid(),
    phone              text unique,
    email              text unique,
    is_anonymous       boolean not null default false,
    phone_confirmed_at timestamptz,
    email_confirmed_at timestamptz,
    last_sign_in_at    timestamptz,
    created_at         timestamptz not null default now()
  );

  -- Same contract as Supabase: the current user id comes from the request JWT,
  -- and no JWT at all (a dashboard/admin operation) means null, not an error.
  create or replace function auth.uid() returns uuid
    language sql stable as $$
    select nullif(nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub', '')::uuid;
  $$;

  grant usage on schema public to anon, authenticated, service_role;
  grant usage on schema auth to anon, authenticated, service_role;
`;

const MIGRATIONS = [
  "supabase/migrations/0001_identity.sql",
  "supabase/migrations/0002_service_requests.sql",
  "supabase/migrations/0003_tighten_function_grants.sql",
  "supabase/migrations/0004_revoke_public_execute.sql",
  "supabase/migrations/0005_identity_sync_and_audit.sql",
  "supabase/migrations/0006_normalize_phone_at_boundary.sql",
  "supabase/migrations/0007_allow_first_phone_attach.sql",
  "supabase/migrations/0008_encrypted_chat.sql",
  "supabase/migrations/0009_delivery_details.sql",
  "supabase/migrations/0010_vaccine_book.sql",
  "supabase/migrations/0011_sealed_requests.sql",
  "supabase/migrations/0012_pin_chat_trigger_search_path.sql",
  "supabase/migrations/0013_retention.sql",
  "supabase/migrations/0014_key_backup.sql",
  "supabase/migrations/0015_vaccine_tables.sql",
  "supabase/migrations/0016_vaccine_patient_views.sql",
  "supabase/migrations/0017_vaccine_staff.sql",
  "supabase/migrations/0018_video_calls.sql",
  "supabase/migrations/0019_sealed_status_notes.sql",
  "supabase/migrations/0020_site_feedback.sql",
  "supabase/migrations/0021_site_feedback_reply_email.sql",
];

export interface TestDb {
  readonly db: PGlite;
  /** Run queries as a signed-in user with this id. */
  asUser<T>(userId: string, run: () => Promise<T>): Promise<T>;
  /** Run queries as a visitor with no session at all. */
  asAnon<T>(run: () => Promise<T>): Promise<T>;
  /**
   * Run as the Supabase auth service does: full table rights, with the
   * caller's JWT claims set — or none, for a dashboard/admin operation.
   * This is the context auth.users updates really happen in.
   */
  asAuthService<T>(userId: string | null, run: () => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export async function createTestDb(): Promise<TestDb> {
  const db = await PGlite.create();
  await db.exec(SUPABASE_SHIM);
  for (const file of MIGRATIONS) {
    await db.exec(readFileSync(resolve(process.cwd(), file), "utf8"));
  }

  async function withRole<T>(role: string, claims: string, run: () => Promise<T>): Promise<T> {
    await db.exec(`select set_config('request.jwt.claims', '${claims}', false); set role ${role};`);
    try {
      return await run();
    } finally {
      await db.exec("reset role; select set_config('request.jwt.claims', '', false);");
    }
  }

  return {
    db,
    asUser: (userId, run) => withRole("authenticated", JSON.stringify({ sub: userId }), run),
    asAnon: (run) => withRole("anon", "", run),
    asAuthService: async (userId, run) => {
      const claims = userId ? JSON.stringify({ sub: userId }) : "";
      await db.exec(`select set_config('request.jwt.claims', '${claims}', false);`);
      try {
        return await run();
      } finally {
        await db.exec(`select set_config('request.jwt.claims', '', false);`);
      }
    },
    close: () => db.close(),
  };
}

/** Creates an auth user, which fires the profile-creation trigger. */
export async function createAuthUser(
  db: PGlite,
  options: { phone?: string; email?: string; anonymous?: boolean } = {},
): Promise<string> {
  const result = await db.query<{ id: string }>(
    `insert into auth.users (phone, email, is_anonymous) values ($1, $2, $3) returning id`,
    [options.phone ?? null, options.email ?? null, options.anonymous ?? false],
  );
  return result.rows[0].id;
}

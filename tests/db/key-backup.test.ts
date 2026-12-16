import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAuthUser, createTestDb, type TestDb } from "./harness";

let ctx: TestDb;
let pharmacist: string;
let patient: string;

const PHARMACY_KEY = "b".repeat(64);
const PATIENT_KEY = "a".repeat(64);

function blob(publicKey: string, ciphertext = "c".repeat(80)) {
  return [publicKey, "s".repeat(22), 600000, "n".repeat(16), ciphertext];
}

async function save(userId: string, args: unknown[]) {
  return ctx.asUser(userId, () => ctx.db.query(`select public.save_key_backup($1, $2, $3, $4, $5)`, args));
}

beforeAll(async () => {
  ctx = await createTestDb();
  const org = await ctx.db.query<{ id: string }>(`insert into public.organization (name) values ('Old Park Pharmacy') returning id`);
  pharmacist = await createAuthUser(ctx.db, { email: "sara-backup@example.test" });
  patient = await createAuthUser(ctx.db, { phone: "+16135550140" });
  await ctx.db.exec(`
    insert into public.staff_membership (user_id, organization_id, role, display_name)
    values ('${pharmacist}', '${org.rows[0].id}', 'pharmacist', 'Sara Demo');
  `);
  for (const [user, key] of [
    [pharmacist, PHARMACY_KEY],
    [patient, PATIENT_KEY],
  ]) {
    await ctx.asUser(user, () => ctx.db.query(`select public.publish_device_public_key($1)`, [key]));
  }
});

afterAll(async () => {
  await ctx.close();
});

describe("key backup", () => {
  it("has no column a private key or recovery code could be stored in the clear", async () => {
    const rows = await ctx.db.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'key_backup'`,
    );
    const names = rows.rows.map((row) => row.column_name);
    for (const forbidden of ["private_key", "recovery_code", "code", "pkcs8"]) expect(names).not.toContain(forbidden);
  });

  it("saves the caller's own backup, readable only by them", async () => {
    await save(pharmacist, blob(PHARMACY_KEY));
    const own = await ctx.asUser(pharmacist, () => ctx.db.query(`select public_key from public.key_backup`));
    expect(own.rows).toEqual([{ public_key: PHARMACY_KEY }]);
    const other = await ctx.asUser(patient, () => ctx.db.query(`select public_key from public.key_backup`));
    expect(other.rows).toHaveLength(0);
    await expect(ctx.asAnon(() => ctx.db.query(`select 1 from public.key_backup`))).rejects.toThrow(/permission denied/i);
  });

  it("replaces the old backup when a new code is made", async () => {
    await save(pharmacist, blob(PHARMACY_KEY, "d".repeat(80)));
    const rows = await ctx.db.query<{ ciphertext: string }>(`select ciphertext from public.key_backup where user_id = $1`, [
      pharmacist,
    ]);
    expect(rows.rows).toEqual([{ ciphertext: "d".repeat(80) }]);
  });

  it("refuses a backup of any key but the caller's published one", async () => {
    await expect(save(patient, blob(PHARMACY_KEY))).rejects.toThrow(/not your published key/);
  });

  it("refuses weak settings, direct writes and visitors", async () => {
    await expect(save(pharmacist, [PHARMACY_KEY, "s".repeat(22), 1000, "n".repeat(16), "c".repeat(80)])).rejects.toThrow();
    await expect(
      ctx.asUser(pharmacist, () =>
        ctx.db.query(`update public.key_backup set ciphertext = $1 where user_id = $2`, ["e".repeat(80), pharmacist]),
      ),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      ctx.asAnon(() => ctx.db.query(`select public.save_key_backup($1, $2, $3, $4, $5)`, blob(PHARMACY_KEY))),
    ).rejects.toThrow(/permission denied/i);
  });

  it("records saves and restores in the audit trail without key material", async () => {
    await ctx.asUser(pharmacist, () => ctx.db.query(`select public.record_key_restore()`));
    await expect(ctx.asUser(patient, () => ctx.db.query(`select public.record_key_restore()`))).rejects.toThrow(
      /no backup/,
    );
    const rows = await ctx.db.query<{ action: string; detail: Record<string, unknown> }>(
      `select action, detail from public.audit_event where subject_table = 'key_backup' order by id`,
    );
    expect(rows.rows.map((row) => row.action)).toEqual([
      "e2e.key_backup_saved",
      "e2e.key_backup_saved",
      "e2e.key_restored",
    ]);
    for (const row of rows.rows) expect(row.detail).toEqual({});
  });
});

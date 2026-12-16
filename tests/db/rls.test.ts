import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAuthUser, createTestDb, type TestDb } from "./harness";

let ctx: TestDb;
let orgId: string;
let otherOrgId: string;
let patientA: string;
let patientB: string;
let pharmacist: string;
let configAdmin: string;
let otherOrgPharmacist: string;

beforeAll(async () => {
  ctx = await createTestDb();
  const { db } = ctx;

  const org = await db.query<{ id: string }>(
    `insert into public.organization (name) values ('Old Park Pharmacy') returning id`,
  );
  orgId = org.rows[0].id;

  patientA = await createAuthUser(db, { phone: "+16135550100" });
  patientB = await createAuthUser(db, { phone: "+16135550101" });
  pharmacist = await createAuthUser(db, { email: "pharmacist@example.test" });
  configAdmin = await createAuthUser(db, { email: "admin@example.test" });
  otherOrgPharmacist = await createAuthUser(db, { email: "other@example.test" });

  // A second organization exists so cross-organization access is really tested.
  const otherOrg = await db.query<{ id: string }>(
    `insert into public.organization (name) values ('Other Pharmacy') returning id`,
  );
  otherOrgId = otherOrg.rows[0].id;

  await db.exec(`
    insert into public.staff_membership (user_id, organization_id, role, display_name)
    values ('${pharmacist}', '${orgId}', 'pharmacist', 'Sara Demo'),
           ('${configAdmin}', '${orgId}', 'config_admin', 'Config Demo'),
           ('${otherOrgPharmacist}', '${otherOrgId}', 'pharmacist', 'Elsewhere Demo');
  `);
});

afterAll(async () => {
  await ctx.close();
});

describe("patient_profile row level security", () => {
  it("creates exactly one profile per new auth user", async () => {
    const rows = await ctx.db.query<{ count: number | string }>(
      `select count(*)::int as count from public.patient_profile where id = $1`,
      [patientA],
    );
    expect(Number(rows.rows[0].count)).toBe(1);
  });

  it("marks an anonymous auth user as a guest", async () => {
    const guest = await createAuthUser(ctx.db, { anonymous: true });
    const rows = await ctx.db.query<{ is_guest: boolean }>(
      `select is_guest from public.patient_profile where id = $1`,
      [guest],
    );
    expect(rows.rows[0].is_guest).toBe(true);
  });

  it("lets a patient read only their own profile", async () => {
    const rows = await ctx.asUser(patientA, () =>
      ctx.db.query<{ id: string }>(`select id from public.patient_profile`),
    );
    expect(rows.rows.map((r) => r.id)).toEqual([patientA]);
  });

  it("hides another patient's profile even when asked for by id", async () => {
    const rows = await ctx.asUser(patientA, () =>
      ctx.db.query(`select id from public.patient_profile where id = $1`, [patientB]),
    );
    expect(rows.rows).toHaveLength(0);
  });

  it("cannot update another patient's profile", async () => {
    await ctx.asUser(patientA, () =>
      ctx.db.query(`update public.patient_profile set full_name = 'Hacked' where id = $1`, [
        patientB,
      ]),
    );
    const rows = await ctx.db.query<{ full_name: string | null }>(
      `select full_name from public.patient_profile where id = $1`,
      [patientB],
    );
    expect(rows.rows[0].full_name).toBeNull();
  });

  it("lets a patient save their own delivery details", async () => {
    await ctx.asUser(patientA, () =>
      ctx.db.query(
        `update public.patient_profile
            set delivery_phone = '613 555 0199',
                delivery_address = '10 Main Street',
                delivery_notes = 'Buzzer 4'
          where id = $1`,
        [patientA],
      ),
    );
    const rows = await ctx.db.query<{
      delivery_phone: string;
      delivery_address: string;
      delivery_notes: string;
    }>(
      `select delivery_phone, delivery_address, delivery_notes
         from public.patient_profile where id = $1`,
      [patientA],
    );
    expect(rows.rows[0]).toEqual({
      delivery_phone: "613 555 0199",
      delivery_address: "10 Main Street",
      delivery_notes: "Buzzer 4",
    });
  });

  it("cannot write delivery details onto another patient's profile", async () => {
    await ctx.asUser(patientA, () =>
      ctx.db.query(`update public.patient_profile set delivery_address = 'Stolen' where id = $1`, [
        patientB,
      ]),
    );
    const rows = await ctx.db.query<{ delivery_address: string | null }>(
      `select delivery_address from public.patient_profile where id = $1`,
      [patientB],
    );
    expect(rows.rows[0].delivery_address).toBeNull();
  });

  it("lets a patient correct their own details", async () => {
    await ctx.asUser(patientA, () =>
      ctx.db.query(`update public.patient_profile set full_name = 'Ada Demo' where id = $1`, [
        patientA,
      ]),
    );
    const rows = await ctx.db.query<{ full_name: string }>(
      `select full_name from public.patient_profile where id = $1`,
      [patientA],
    );
    expect(rows.rows[0].full_name).toBe("Ada Demo");
  });

  it("refuses to let a patient mark their own phone verified", async () => {
    await expect(
      ctx.asUser(patientA, () =>
        ctx.db.query(`update public.patient_profile set phone_verified_at = now() where id = $1`, [
          patientA,
        ]),
      ),
    ).rejects.toThrow(/permission denied/i);
  });

  it("refuses to let a patient move themselves to another organization", async () => {
    await expect(
      ctx.asUser(patientA, () =>
        ctx.db.query(`update public.patient_profile set organization_id = $1 where id = $2`, [
          otherOrgId,
          patientA,
        ]),
      ),
    ).rejects.toThrow(/permission denied/i);
  });

  it("refuses to let a patient stop being a guest", async () => {
    await expect(
      ctx.asUser(patientA, () =>
        ctx.db.query(`update public.patient_profile set is_guest = false where id = $1`, [patientA]),
      ),
    ).rejects.toThrow(/permission denied/i);
  });

  it("refuses to let a patient insert a profile for anyone", async () => {
    await expect(
      ctx.asUser(patientA, () =>
        ctx.db.query(`insert into public.patient_profile (id, organization_id) values ($1, $2)`, [
          patientB,
          orgId,
        ]),
      ),
    ).rejects.toThrow(/permission denied/i);
  });

  it("refuses to let a patient delete a profile", async () => {
    await expect(
      ctx.asUser(patientA, () =>
        ctx.db.query(`delete from public.patient_profile where id = $1`, [patientA]),
      ),
    ).rejects.toThrow(/permission denied/i);
  });

  it("shows a visitor with no session nothing at all", async () => {
    await expect(
      ctx.asAnon(() => ctx.db.query(`select id from public.patient_profile`)),
    ).rejects.toThrow(/permission denied/i);
  });
});

describe("staff access", () => {
  it("lets a pharmacist read patients in their own organization", async () => {
    const rows = await ctx.asUser(pharmacist, () =>
      ctx.db.query<{ id: string }>(`select id from public.patient_profile`),
    );
    const ids = rows.rows.map((r) => r.id);
    expect(ids).toContain(patientA);
    expect(ids).toContain(patientB);
  });

  it("does not let a pharmacist from another pharmacy read these patients", async () => {
    const rows = await ctx.asUser(otherOrgPharmacist, () =>
      ctx.db.query<{ id: string }>(`select id from public.patient_profile`),
    );
    expect(rows.rows.map((r) => r.id)).not.toContain(patientA);
  });

  // Every auth user, staff included, gets their own patient profile, so the
  // question is never "zero rows" — it is whether they can reach a patient.
  it("keeps configuration admins out of clinical records", async () => {
    const rows = await ctx.asUser(configAdmin, () =>
      ctx.db.query<{ id: string }>(`select id from public.patient_profile`),
    );
    expect(rows.rows.map((r) => r.id)).toEqual([configAdmin]);
  });

  it("stops staff access as soon as the membership is deactivated", async () => {
    await ctx.db.exec(
      `update public.staff_membership set is_active = false where user_id = '${pharmacist}'`,
    );
    const rows = await ctx.asUser(pharmacist, () =>
      ctx.db.query<{ id: string }>(`select id from public.patient_profile`),
    );
    expect(rows.rows.map((r) => r.id)).toEqual([pharmacist]);

    await ctx.db.exec(
      `update public.staff_membership set is_active = true where user_id = '${pharmacist}'`,
    );
  });

  it("lets a staff member see only their own membership row", async () => {
    const rows = await ctx.asUser(pharmacist, () =>
      ctx.db.query<{ user_id: string }>(`select user_id from public.staff_membership`),
    );
    expect(rows.rows.map((r) => r.user_id)).toEqual([pharmacist]);
  });
});

describe("vaccine book", () => {
  it("lets clinical staff read their pharmacy book and hides it from everyone else", async () => {
    await ctx.db.query(
      `insert into public.vaccine_book (organization_id, state) values ($1, '{"vaccines":[]}'::jsonb)`,
      [orgId],
    );

    const staff = await ctx.asUser(pharmacist, () =>
      ctx.db.query<{ organization_id: string }>(`select organization_id from public.vaccine_book`),
    );
    expect(staff.rows.map((row) => row.organization_id)).toEqual([orgId]);

    const patient = await ctx.asUser(patientA, () =>
      ctx.db.query(`select organization_id from public.vaccine_book`),
    );
    expect(patient.rows).toHaveLength(0);

    const admin = await ctx.asUser(configAdmin, () =>
      ctx.db.query(`select organization_id from public.vaccine_book`),
    );
    expect(admin.rows).toHaveLength(0);

    const other = await ctx.asUser(otherOrgPharmacist, () =>
      ctx.db.query(`select organization_id from public.vaccine_book`),
    );
    expect(other.rows).toHaveLength(0);

    await expect(
      ctx.asUser(patientA, () =>
        ctx.db.query(`update public.vaccine_book set state = '{}'::jsonb where organization_id = $1`, [orgId]),
      ),
    ).rejects.toThrow(/permission denied/i);
  });
});

describe("audit trail", () => {
  it("is unreadable and unwritable through the API roles", async () => {
    await expect(
      ctx.asUser(pharmacist, () => ctx.db.query(`select * from public.audit_event`)),
    ).rejects.toThrow(/permission denied/i);

    await expect(
      ctx.asUser(pharmacist, () =>
        ctx.db.query(
          `insert into public.audit_event (actor_role, action, subject_table) values ('x','y','z')`,
        ),
      ),
    ).rejects.toThrow(/permission denied/i);
  });
});

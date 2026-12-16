import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAuthUser, createTestDb, type TestDb } from "./harness";

let ctx: TestDb;
let pharmacist: string;
let patient: string;

beforeAll(async () => {
  ctx = await createTestDb();
  const org = await ctx.db.query<{ id: string }>(`insert into public.organization (name) values ('Old Park Pharmacy') returning id`);
  pharmacist = await createAuthUser(ctx.db, { email: "sara-feedback@example.test" });
  patient = await createAuthUser(ctx.db, { phone: "+16135550170" });
  await ctx.db.exec(`
    insert into public.staff_membership (user_id, organization_id, role, display_name)
    values ('${pharmacist}', '${org.rows[0].id}', 'pharmacist', 'Sara Demo R.Ph');
  `);
});

afterAll(async () => {
  await ctx.close();
});

const count = (rows: { rows: unknown[] }) => rows.rows.length;

describe("website feedback", () => {
  it("lets a visitor with no session leave a note, trimmed", async () => {
    const id = await ctx.asAnon(() => ctx.db.query<{ id: string }>(`select public.submit_site_feedback('  More evening hours please  ') as id`));
    expect(id.rows[0].id).toBeTruthy();
    const stored = await ctx.db.query<{ message: string }>(`select message from public.site_feedback where id = $1`, [id.rows[0].id]);
    expect(stored.rows[0].message).toBe("More evening hours please");
  });

  it("keeps a reply email only when the visitor gives one", async () => {
    const withEmail = await ctx.asAnon(() => ctx.db.query<{ id: string }>(`select public.submit_site_feedback('Open Sundays?', ' sam@example.org ') as id`));
    const without = await ctx.asAnon(() => ctx.db.query<{ id: string }>(`select public.submit_site_feedback('Nice site', '') as id`));
    const stored = await ctx.db.query<{ id: string; reply_email: string | null }>(
      `select id, reply_email from public.site_feedback where id in ($1, $2)`,
      [withEmail.rows[0].id, without.rows[0].id],
    );
    const byId = Object.fromEntries(stored.rows.map((r) => [r.id, r.reply_email]));
    expect(byId[withEmail.rows[0].id]).toBe("sam@example.org");
    expect(byId[without.rows[0].id]).toBeNull();
    await expect(ctx.asAnon(() => ctx.db.query(`select public.submit_site_feedback('Hi', 'not-an-email')`))).rejects.toThrow();
  });

  it("rejects empty and over-long notes", async () => {
    await expect(ctx.asAnon(() => ctx.db.query(`select public.submit_site_feedback('   ')`))).rejects.toThrow();
    await expect(ctx.asAnon(() => ctx.db.query(`select public.submit_site_feedback($1)`, ["x".repeat(2001)]))).rejects.toThrow();
  });

  it("lets nobody write to the table directly", async () => {
    await expect(ctx.asAnon(() => ctx.db.query(`insert into public.site_feedback (message) values ('fake')`))).rejects.toThrow();
    await expect(ctx.asUser(patient, () => ctx.db.query(`insert into public.site_feedback (message) values ('fake')`))).rejects.toThrow();
  });

  it("shows feedback only to clinical staff", async () => {
    await expect(ctx.asAnon(() => ctx.db.query(`select * from public.site_feedback`))).rejects.toThrow();
    expect(count(await ctx.asUser(patient, () => ctx.db.query(`select * from public.site_feedback`)))).toBe(0);
    expect(count(await ctx.asUser(pharmacist, () => ctx.db.query(`select * from public.site_feedback`)))).toBeGreaterThan(0);
  });
});
